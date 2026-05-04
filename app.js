// === Constants & Initial Config ===
const GOAL_VOLUME = 5000; // 5L
const DRINK_AMOUNT = 500; // 500ml per completed action
const INTERVAL_MS = 1 * 60 * 1000; // 1 minute in ms
const ALERT_REPEAT_MS = 10000; // 10 seconds between audio alerts if ignored

// Web Audio API context for generating sound
let audioCtx = null;
let audioAllowed = false;

// DOM Elements
const currentVolumeEl = document.getElementById('currentVolume');
const timerDisplay = document.getElementById('timerDisplay');
const drinkEarlyBtn = document.getElementById('drinkEarlyBtn');
const resetDailyBtn = document.getElementById('resetDailyBtn');
const reminderModal = document.getElementById('reminderModal');
const celebrationModal = document.getElementById('celebrationModal');
const taskCompletedBtn = document.getElementById('taskCompletedBtn');
const closeCelebrationBtn = document.getElementById('closeCelebrationBtn');
const progressCircle = document.querySelector('.progress-ring__circle');
const permissionBanner = document.getElementById('audioPermissionBanner');
const dismissBannerBtn = document.getElementById('dismissBannerBtn');
const glassModal = document.querySelector('#reminderModal .glass-modal');

// Calculate Circle Circumference for Progress Ring
const radius = progressCircle.r.baseVal.value;
const circumference = radius * 2 * Math.PI;
progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
progressCircle.style.strokeDashoffset = circumference;

// Safe LocalStorage Wrappers - prevents errors when running local file://
function getStorage(key, def) {
    try {
        const val = localStorage.getItem(key);
        return val ? val : def;
    } catch(e) {
        console.warn('LocalStorage not available');
        return def;
    }
}
function setStorage(key, val) {
    try {
        localStorage.setItem(key, val);
    } catch (e) {}
}

// State Variables
let totalDrank = parseInt(getStorage('waterTotalDrank', '0'));
if (isNaN(totalDrank)) totalDrank = 0;

let nextDrinkTimeStr = getStorage('waterNextDrinkTime', null);
let nextDrinkTime = Date.now() + INTERVAL_MS;

if (nextDrinkTimeStr && nextDrinkTimeStr !== 'NaN') {
    nextDrinkTime = parseInt(nextDrinkTimeStr);
    if (isNaN(nextDrinkTime)) {
        nextDrinkTime = Date.now() + INTERVAL_MS;
    }
}

let uiInterval = null;
let alertInterval = null;
let isModalOpen = false;

// === Initialization ===
function init() {
    updateProgressUI();
    forceTimerUpdate(); // Manually update timer text instantly before interval tick
    startUITimer();

    // Attempt to register initial interaction to unlock audio
    document.body.addEventListener('click', () => {
        if (!audioCtx) unlockAudio();
    }, { once: true });
    
    // Show banner if audio isn't allowed yet
    setTimeout(() => {
        if (!audioAllowed) permissionBanner.classList.add('show');
    }, 2000);
}

// === Audio Synthesis Generator ===
function unlockAudio() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContext();
        
        const osc = audioCtx.createOscillator();
        osc.connect(audioCtx.destination);
        osc.start(0);
        osc.stop(0.01);
        
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        audioAllowed = true;
        permissionBanner.classList.remove('show');
    } catch(e) {
        console.error("Audio Context initialization failed");
    }
}

function playModernChime() {
    if (!audioCtx || audioCtx.state !== 'running') return;
    
    const t = audioCtx.currentTime;
    const playNote = (freq, delay) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + delay);
        
        gain.gain.setValueAtTime(0, t + delay);
        gain.gain.linearRampToValueAtTime(0.5, t + delay + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 1.5);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start(t + delay);
        osc.stop(t + delay + 1.5);
    };

    playNote(659.25, 0);    
    playNote(880.00, 0.15); 
    playNote(1046.50, 0.3); 
}

// === Core Logic ===
function saveState() {
    setStorage('waterTotalDrank', totalDrank.toString());
    setStorage('waterNextDrinkTime', nextDrinkTime.toString());
}

function updateProgressUI() {
    currentVolumeEl.textContent = totalDrank;
    
    const percent = Math.min(totalDrank / GOAL_VOLUME, 1);
    const offset = circumference - percent * circumference;
    progressCircle.style.strokeDashoffset = offset;
    
    if (totalDrank >= GOAL_VOLUME) {
        progressCircle.style.stroke = '#00FF9D'; 
    } else {
        progressCircle.style.stroke = 'var(--accent-color)';
    }
}

function setProgress(amount) {
    if (totalDrank >= GOAL_VOLUME) return; 
    
    totalDrank += amount;
    if (totalDrank > GOAL_VOLUME) totalDrank = GOAL_VOLUME;
    
    updateProgressUI();
    
    if (totalDrank >= GOAL_VOLUME) {
        showCelebration();
        nextDrinkTime = Date.now() + 86400000; 
    } else {
        nextDrinkTime = Date.now() + INTERVAL_MS;
    }
    
    saveState();
    forceTimerUpdate();
}

// === Timer and Alerts ===
function forceTimerUpdate() {
    if (totalDrank >= GOAL_VOLUME) {
        timerDisplay.textContent = "DONE 🎉";
        return;
    }

    const now = Date.now();
    const diff = nextDrinkTime - now;

    if (diff <= 0) {
        timerDisplay.textContent = "00:00:00";
        if (!isModalOpen) {
            triggerReminder();
        }
    } else {
        const diffSecs = Math.floor(diff / 1000);
        const hrs = Math.floor(diffSecs / 3600).toString().padStart(2, '0');
        const mins = Math.floor((diffSecs % 3600) / 60).toString().padStart(2, '0');
        const secs = (diffSecs % 60).toString().padStart(2, '0');
        timerDisplay.textContent = `${hrs}:${mins}:${secs}`;
    }
}

function startUITimer() {
    if (uiInterval) clearInterval(uiInterval);
    uiInterval = setInterval(forceTimerUpdate, 1000);
}

function triggerReminder() {
    isModalOpen = true;
    reminderModal.classList.add('active');
    playModernChime();
    
    alertInterval = setInterval(() => {
        if (!isModalOpen) return clearInterval(alertInterval);
        playModernChime();
        glassModal.classList.add('modal-alerting');
        setTimeout(() => glassModal.classList.remove('modal-alerting'), 1400); 
    }, ALERT_REPEAT_MS);
}

function closeReminder() {
    isModalOpen = false;
    reminderModal.classList.remove('active');
    glassModal.classList.remove('modal-alerting');
    clearInterval(alertInterval);
}

function showCelebration() {
    celebrationModal.classList.add('active');
}

// === Event Listeners ===
drinkEarlyBtn.addEventListener('click', () => {
    setProgress(DRINK_AMOUNT);
});

taskCompletedBtn.addEventListener('click', () => {
    setProgress(DRINK_AMOUNT);
    closeReminder();
});

resetDailyBtn.addEventListener('click', () => {
    totalDrank = 0;
    nextDrinkTime = Date.now() + INTERVAL_MS;
    saveState();
    updateProgressUI();
    forceTimerUpdate();
});

closeCelebrationBtn.addEventListener('click', () => {
    celebrationModal.classList.remove('active');
});

dismissBannerBtn.addEventListener('click', () => {
    permissionBanner.classList.remove('show');
});

// === Firebase Authentication Logic ===
const authOverlay = document.getElementById('authOverlay');
const authForm = document.getElementById('authForm');
const emailInput = document.getElementById('emailInput');
const passwordInput = document.getElementById('passwordInput');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authToggleBtn = document.getElementById('authToggleBtn');
const authTitle = document.getElementById('authTitle');
const authSubtitle = document.getElementById('authSubtitle');
const authError = document.getElementById('authError');
const authToggleText = document.getElementById('authToggleText');
const mainApp = document.getElementById('mainApp');
const logoutBtn = document.getElementById('logoutBtn');

let isLoginMode = true;

if (authToggleBtn) {
    authToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        isLoginMode = !isLoginMode;
        authError.style.display = 'none';
        if (isLoginMode) {
            authTitle.textContent = "Welcome Back";
            authSubtitle.textContent = "Sign in to track your hydration.";
            authSubmitBtn.textContent = "Sign In";
            authToggleText.textContent = "Don't have an account?";
            authToggleBtn.textContent = "Sign Up";
        } else {
            authTitle.textContent = "Create Account";
            authSubtitle.textContent = "Join us and stay hydrated.";
            authSubmitBtn.textContent = "Sign Up";
            authToggleText.textContent = "Already have an account?";
            authToggleBtn.textContent = "Sign In";
        }
    });
}

if (authForm) {
    authForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = emailInput.value.trim();
        const password = passwordInput.value;
        
        authError.style.display = 'none';
        authSubmitBtn.disabled = true;
        authSubmitBtn.textContent = "Loading...";

        if (isLoginMode) {
            auth.signInWithEmailAndPassword(email, password)
                .catch(error => {
                    authError.textContent = error.message;
                    authError.style.display = 'block';
                    authSubmitBtn.disabled = false;
                    authSubmitBtn.textContent = "Sign In";
                });
        } else {
            auth.createUserWithEmailAndPassword(email, password)
                .catch(error => {
                    authError.textContent = error.message;
                    authError.style.display = 'block';
                    authSubmitBtn.disabled = false;
                    authSubmitBtn.textContent = "Sign Up";
                });
        }
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        auth.signOut();
    });
}

// Watch Auth State
if (typeof auth !== 'undefined') {
    auth.onAuthStateChanged(user => {
        if (user) {
            // Logged in
            if (authOverlay) authOverlay.classList.remove('active');
            if (mainApp) {
                mainApp.style.opacity = '1';
                mainApp.style.pointerEvents = 'all';
            }
            if (authSubmitBtn) {
                authSubmitBtn.disabled = false;
                authSubmitBtn.textContent = isLoginMode ? "Sign In" : "Sign Up";
            }
        } else {
            // Logged out
            if (authOverlay) authOverlay.classList.add('active');
            if (mainApp) {
                mainApp.style.opacity = '0';
                mainApp.style.pointerEvents = 'none';
            }
        }
    });
}

// Run
init();
