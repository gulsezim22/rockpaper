// --- КОНФИГУРАЦИЯ ---
// !!! АДРЕС ВАШЕГО КОНТРАКТА !!!
const CONTRACT_ADDRESS = "0x3D42AD7A3AEFDf99038Cd61053913CFCA4944b95";

// !!! ABI ВАШЕГО КОНТРАКТА (сгенерирован на основе предоставленного кода) !!!
const CONTRACT_ABI = [
    // Функции для чтения (View/Read)
    "function getPlayerStats(address _player) view returns (uint256, uint256)",
    "function getCurrentGame(address _player) view returns (tuple(address player, uint256 playerChoice, uint256 contractChoice, uint256 result, uint256 betAmount, bool resolved, uint256 timestamp))",
    "function ENTRY_FEE() view returns (uint256)",
    "function owner() view returns (address)",
    // Функция для записи (Write/Transaction)
    "function playWithBNB(uint256 _playerChoice) payable",
    // События (Events)
    "event GamePlayed(address indexed player, uint256 playerChoice, uint256 contractChoice, uint256 result, uint256 betAmount, uint256 timestamp)",
    "event PrizePaid(address indexed player, uint256 amount)"
];

const ENTRY_FEE = ethers.utils.parseEther("0.0001"); // Совпадает с ENTRY_FEE в контракте

// Маппинг для отображения
// 1=Rock, 2=Paper, 3=Scissors (Choice enum)
const CHOICE_MAP = { 1: "🪨 Камень", 2: "📄 Бумага", 3: "✂️ Ножницы" };
// 1=Win, 2=Lose, 3=Draw (GameResult enum)
const RESULT_MAP = { 0: "Ожидание", 1: "✅ Вы победили", 2: "❌ Вы проиграли", 3: "🤝 Ничья" };
// --------------------

let provider;
let signer;
let contract;
let currentAccount = null;

const accountAddressEl = document.getElementById('account-address');
const connectBtn = document.getElementById('connect-wallet-btn');
const gameControls = document.getElementById('game-controls');
const statusMessageEl = document.getElementById('transaction-status');

// --- Инициализация и подключение ---

async function init() {
    if (typeof window.ethereum !== 'undefined') {
        connectBtn.addEventListener('click', connectWallet);
        // Добавляем слушателей к кнопкам выбора
        document.querySelectorAll('.choice-btn').forEach(button => {
            button.addEventListener('click', () => play(parseInt(button.dataset.choice))); // Вызов play()
        });

        // Слушатели для смены аккаунта/сети
        window.ethereum.on('accountsChanged', handleAccountsChanged);
        window.ethereum.on('chainChanged', () => window.location.reload());

    } else {
        accountAddressEl.textContent = "Установите MetaMask!";
        connectBtn.disabled = true;
    }
}

async function connectWallet() {
    try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        handleAccountsChanged(accounts);
    } catch (error) {
        console.error("Connection error:", error);
        alert("Не удалось подключиться к MetaMask. Проверьте консоль.");
    }
}

function handleAccountsChanged(accounts) {
    if (accounts.length === 0) {
        console.log('Пользователь отключил аккаунты.');
        currentAccount = null;
        accountAddressEl.textContent = "Не подключено";
        gameControls.style.display = 'none';
    } else if (accounts[0] !== currentAccount) {
        currentAccount = accounts[0];
        provider = new ethers.providers.Web3Provider(window.ethereum);
        signer = provider.getSigner();
        contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

        accountAddressEl.textContent = currentAccount.substring(0, 6) + '...' + currentAccount.substring(currentAccount.length - 4);
        gameControls.style.display = 'block';
        connectBtn.style.display = 'none';

        // Загрузка статистики и истории
        loadGameData();
    }
}

// --- Функции игры ---

async function play(choice) {
    if (!currentAccount) {
        alert("Пожалуйста, подключите кошелек!");
        return;
    }

    try {
        statusMessageEl.className = 'status-message';
        statusMessageEl.textContent = `Отправка транзакции (Выбор: ${CHOICE_MAP[choice]})... Подтвердите в MetaMask.`;

        // Вызов функции playWithBNB с прикреплением 0.0001 ETH/BNB
        const tx = await contract.playWithBNB(choice, { value: ENTRY_FEE });
        
        statusMessageEl.textContent = "Транзакция отправлена. Ожидаем подтверждения...";
        const receipt = await tx.wait(); // Ожидание завершения транзакции

        statusMessageEl.className = 'status-message success';
        statusMessageEl.textContent = `Игра завершена! Hash: ${receipt.transactionHash.substring(0, 10)}...`;
        
        // Ссылка на транзакцию 
        console.log("Хеш транзакции:", receipt.transactionHash);

        loadGameData(); // Обновление истории

    } catch (error) {
        console.error("Ошибка транзакции:", error);
        statusMessageEl.className = 'status-message error';
        let errorMessage = "Транзакция отменена или произошла ошибка.";
        if (error.code === 4001) {
            errorMessage = "Вы отклонили транзакцию.";
        } else if (error.data && error.data.message) {
             // Попытка извлечь сообщение об ошибке, если транзакция провалилась
             errorMessage = error.data.message.includes("Previous game not resolved") ? "Предыдущая игра не завершена" : "Ошибка: " + error.data.message;
        }
        statusMessageEl.textContent = errorMessage;
    }
}

// --- Загрузка данных и истории ---

async function loadGameData() {
    if (!currentAccount) return;

    try {
        const providerForRead = new ethers.providers.Web3Provider(window.ethereum);
        const readContract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, providerForRead);

        // Получение статистики
        const [wins, losses] = await readContract.getPlayerStats(currentAccount);
        document.getElementById('wins-count').textContent = wins.toString();
        document.getElementById('losses-count').textContent = losses.toString();
        
        // Получение последней игры
        const game = await readContract.getCurrentGame(currentAccount); 

        const gameDetailsEl = document.getElementById('last-game-details');
        
        // Проверяем, была ли сыграна хотя бы одна игра (player не равен address(0))
        if (game.player !== ethers.constants.AddressZero) {
            // Преобразование времени из Unix в читаемый формат
            const date = new Date(game.timestamp.toNumber() * 1000); 

            gameDetailsEl.innerHTML = `
                <li>Ваш выбор: <strong>${CHOICE_MAP[game.playerChoice]}</strong></li>
                <li>Выбор контракта: <strong>${CHOICE_MAP[game.contractChoice]}</strong></li>
                <li>Результат: <strong>${RESULT_MAP[game.result]}</strong></li>
                <li>Ставка: ${ethers.utils.formatEther(game.betAmount)} ETH</li>
                <li>Время: ${date.toLocaleString()}</li>
            `;
        } else {
            gameDetailsEl.innerHTML = `<li>Пока не сыграно ни одной игры.</li>`;
        }

    } catch (error) {
        console.error("Ошибка загрузки данных игры:", error);
        document.getElementById('game-history').innerHTML = "<p>Не удалось загрузить историю. Проверьте адрес контракта и сеть.</p>";
    }
}

// Запуск приложения
window.addEventListener('load', init);