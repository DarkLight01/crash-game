import React, { useState, useEffect, useRef } from 'react';
import crypto from 'crypto-js';
import { Line } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    LineElement,
    CategoryScale,
    LinearScale,
    Title,
    Tooltip,
    Legend,
    TimeScale,
    PointElement
} from 'chart.js';
import 'chartjs-adapter-date-fns'; // Import date-fns adapter
import { format } from 'date-fns'; // Import format function from date-fns

// Register chart components
ChartJS.register(LineElement, CategoryScale, LinearScale, Title, Tooltip, Legend, TimeScale, PointElement);

const App = () => {
    const [balance, setBalance] = useState(1000);
    const [bet, setBet] = useState('');
    const [crashPoint, setCrashPoint] = useState(0);
    const [multiplier, setMultiplier] = useState(1.0);
    const [gameRunning, setGameRunning] = useState(false);
    const [crashed, setCrashed] = useState(false);
    const [hasCashedOut, setHasCashedOut] = useState(false);
    const [betAmount, setBetAmount] = useState(0); // Track the bet amount
    const [chartData, setChartData] = useState({
        labels: [],
        datasets: [{
            label: 'Multiplier',
            data: [],
            borderColor: 'yellow',
            backgroundColor: 'rgba(255, 255, 0, 0.2)',
            pointBackgroundColor: 'blue',
            pointBorderColor: 'blue',
            pointHoverBackgroundColor: 'blue',
            pointHoverBorderColor: 'blue',
            fill: true,
            pointRadius: 6,
            pointHoverRadius: 8,
            pointBorderWidth: 2
        }]
    });
    const [recentBets, setRecentBets] = useState([]);
    const [serverSeed, setServerSeed] = useState('');
    const [blockHash, setBlockHash] = useState('');
    const chartRef = useRef();

    useEffect(() => {
        const generateSeed = () => crypto.lib.WordArray.random(16).toString(crypto.enc.Hex);
        setServerSeed(generateSeed());
        setBlockHash(generateSeed());
    }, [gameRunning]);

    useEffect(() => {
        if (gameRunning) {
            const calculateCrashPoint = () => {
                const gameHash = '78a9757d3be42b74a3f70239078ad9317125fe9ee630d5bdada46de963e56752'; // Example hash
                const hmac = crypto.HmacSHA256(blockHash, crypto.enc.Hex.parse(gameHash));
                const hexValue = hmac.toString(crypto.enc.Hex).slice(0, 8);
                const decimalValue = parseInt(hexValue, 16);

                const calculatedCrashPoint = Math.max(1, (Math.pow(2, 32) / (decimalValue + 1)) * (1 - 0.01));
                setCrashPoint(calculatedCrashPoint);
            };

            calculateCrashPoint();
        }
    }, [gameRunning, blockHash]);

    useEffect(() => {
        if (gameRunning) {
            const calculateIncrement = (currentMultiplier) => {
                if (currentMultiplier < 2) return 0.01;
                if (currentMultiplier < 3) return 0.02;
                if (currentMultiplier < 5) return 0.03;
                if (currentMultiplier < 10) return 0.05;
                return 0.1;
            };

            const interval = setInterval(() => {
                setMultiplier(prevMultiplier => {
                    const increment = calculateIncrement(prevMultiplier);
                    const newMultiplier = prevMultiplier + increment;

                    setChartData(prevData => ({
                        labels: [...prevData.labels, new Date()],
                        datasets: [{
                            ...prevData.datasets[0],
                            data: [...prevData.datasets[0].data, newMultiplier]
                        }]
                    }));

                    if (newMultiplier >= crashPoint) {
                        clearInterval(interval);
                        setCrashed(true);
                        setGameRunning(false);
                        setHasCashedOut(false); // Ensure cash out status is reset
                        setRecentBets(prevBets => [{ time: new Date(), multiplier: newMultiplier }, ...prevBets].slice(0, 5)); // Keep only latest 5 bets
                    }
                    return newMultiplier;
                });
            }, 200); // Slowed down to 200ms interval

            return () => clearInterval(interval);
        }
    }, [gameRunning, crashPoint]);

    const handleBetChange = (e) => {
        const newBet = e.target.value;
        // Ensure bet amount is valid number
        if (newBet === '' || !isNaN(parseFloat(newBet))) {
            setBet(newBet);
        }
    };

    const startGame = () => {
        const parsedBet = parseFloat(bet);
        if (isNaN(parsedBet) || parsedBet <= 0) {
            alert('Invalid bet amount!');
            return;
        }

        if (parsedBet > balance) {
            alert('Insufficient balance!');
            return;
        }

        setBetAmount(parsedBet); // Set bet amount
        setBalance(prevBalance => Math.max(prevBalance - parsedBet, 0)); // Deduct bet amount from balance
        setGameRunning(true);
        setCrashed(false);
        setHasCashedOut(false); // Reset cash out status
        setMultiplier(1.0);
        setChartData({
            labels: [],
            datasets: [{
                label: 'Multiplier',
                data: [],
                borderColor: 'yellow',
                backgroundColor: 'rgba(255, 255, 0, 0.2)',
                pointBackgroundColor: 'blue',
                pointBorderColor: 'blue',
                pointHoverBackgroundColor: 'blue',
                pointHoverBorderColor: 'blue',
                fill: true,
                pointRadius: 6,
                pointHoverRadius: 8,
                pointBorderWidth: 2
            }]
        });
    };

    const cashOut = () => {
        if (gameRunning && !hasCashedOut) {
            const winningAmount = betAmount * multiplier;
            setBalance(prevBalance => Math.max(prevBalance + winningAmount, 0)); // Correct the balance update logic
            setHasCashedOut(true); // Set cash out status to prevent multiple cashouts
        }
    };

    useEffect(() => {
        if (crashed && !hasCashedOut) {
            // No additional balance deduction if crashed and not cashed out
        }
    }, [crashed, hasCashedOut]);

    useEffect(() => {
        if (crashed) {
            setRecentBets(prevBets => [{ time: new Date(), multiplier: multiplier }, ...prevBets].slice(0, 5)); // Keep only latest 5 bets
        }
    }, [crashed, multiplier]);

    return (
        <div style={{ padding: '20px', textAlign: 'center', backgroundColor: '#1e1e1e', color: '#ffffff', minHeight: '100vh' }}>
            <h1>Crash Casino Game</h1>
            <div style={{ marginBottom: '20px' }}>
                <p>Balance: ${balance.toFixed(2)}</p>
                <input
                    type="number"
                    value={bet}
                    onChange={handleBetChange}
                    placeholder="Enter your bet"
                    disabled={gameRunning} // Ensure gameRunning is correctly set
                    style={{ marginRight: '10px', padding: '5px' }}
                />
                <button onClick={startGame} disabled={gameRunning} style={{ marginRight: '10px', backgroundColor: 'green', color: 'white', padding: '10px' }}>Start Game</button>
                {gameRunning && <button onClick={cashOut} disabled={hasCashedOut} style={{ backgroundColor: '#007bff', color: 'white', padding: '10px' }}>Cash Out</button>}
            </div>
            <div style={{ marginBottom: '20px' }}>
                {gameRunning ? (
                    <div>
                        <p>Multiplier: <span style={{ color: crashed ? 'red' : 'white' }}>{multiplier.toFixed(2)}x</span></p>
                        {crashed && <p>{multiplier >= crashPoint ? "Crash!" : "Lost!"}</p>}
                    </div>
                ) : (
                    <p>Crash Point: {crashPoint.toFixed(2)}x</p>
                )}
            </div>
            <div style={{ marginBottom: '20px' }}>
                <h2>Recent Bets Multipliers</h2>
                <ul style={{ listStyleType: 'none', padding: 0 }}>
                    {recentBets.length === 0 ? (
                        <li>No recent bets</li>
                    ) : (
                        recentBets.map((bet, index) => (
                            <li key={index} style={{ marginBottom: '10px' }}>
                                {`Time: ${bet.time.toLocaleTimeString()} - Multiplier: ${bet.multiplier.toFixed(2)}x`}
                            </li>
                        ))
                    )}
                </ul>
            </div>
            <div>
                <Line
                    data={chartData}
                    options={{
                        responsive: true,
                        plugins: {
                            legend: {
                                display: false
                            },
                            tooltip: {
                                callbacks: {
                                    label: function(context) {
                                        const label = context.dataset.label || '';
                                        const value = context.raw || 0;
                                        const time = format(context.label, 'HH:mm:ss'); // Corrected format string
                                        return `${label}: ${value.toFixed(2)}x (${time})`;
                                    }
                                }
                            }
                        },
                        scales: {
                            x: {
                                type: 'time',
                                time: {
                                    unit: 'second',
                                    displayFormats: {
                                        second: 'HH:mm:ss'
                                    }
                                },
                                title: {
                                    display: true,
                                    text: 'Time'
                                }
                            },
                            y: {
                                title: {
                                    display: true,
                                    text: 'Multiplier'
                                },
                                ticks: {
                                    stepSize: 0.1
                                }
                            }
                        }
                    }}
                    ref={chartRef}
                />
            </div>
        </div>
    );
};

export default App;
