// Firebase Auth Setup (Mandatory Boilerplate)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

let auth;
let userId = 'anon';

// --- GAME LOGIC ---

let canvas, ctx;
let ship, asteroids, bullets, score, lives, level, gameOn;
let keys = {};
let messageTimeout = null;

// Game Constants
const FRICTION = 0.95;
const TURN_SPEED = 300; // degrees per second
const THRUST_ACCEL = 50; // pixels per second per second
// Make ship size adjustable for responsive/mobile scaling. Default will be overridden in resize.
let SHIP_SIZE = 30; // height in pixels (will be recalculated on resize)
const BULLET_SPEED = 500; // pixels per second
const BULLET_LIFETIME = 1.0; // seconds
const ASTEROID_SPEED = 50; // max initial speed
const FPS = 60; // frames per second
const INVULNERABILITY_TIME = 3; // seconds of invulnerability after respawn
const HYPERSPACE_COOLDOWN = 3 * FPS; // 3 seconds cooldown
const MAX_STARS = 100;
const PARTICLE_LIFETIME = 0.5; // seconds

let stars;
let particles;

// Utility Functions
function distBetweenPoints(x1, y1, x2, y2) {
    return Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
}

function showMessage(text, duration) {
    const messageBox = document.getElementById('game-message');
    messageBox.innerText = text;
    messageBox.classList.remove('hidden');

    if (messageTimeout) {
        clearTimeout(messageTimeout);
    }
    messageTimeout = setTimeout(() => {
        messageBox.classList.add('hidden');
    }, duration);
}

// Star Field Initialization
function initializeStars() {
    stars = [];
    for (let i = 0; i < MAX_STARS; i++) {
        stars.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            r: Math.random() * 2 + 0.5, // radius 0.5 to 2.5
            color: Math.random() > 0.9 ? "#FFFFFF" : "#555555" // mostly gray, some bright white
        });
    }
}

// Game Objects
class Ship {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.a = Math.PI / 2; // angle in radians (pointing up)
        this.r = SHIP_SIZE / 2;
        this.rot = 0;
        this.xv = 0;
        this.yv = 0;
        this.canShoot = true;
        this.invulnTime = 0; // Invulnerability frames
        this.hyperspaceTime = 0; // Cooldown timer
    }
    draw() {
        // Draw ship body
        ctx.strokeStyle = "#00ffff"; // Neon blue
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Nose of the ship
        ctx.moveTo(
            this.x + 4 / 3 * this.r * Math.cos(this.a),
            this.y - 4 / 3 * this.r * Math.sin(this.a)
        );
        // Rear left
        ctx.lineTo(
            this.x - this.r * (2 / 3 * Math.cos(this.a) + Math.sin(this.a)),
            this.y + this.r * (2 / 3 * Math.sin(this.a) - Math.cos(this.a))
        );
        // Rear right
        ctx.lineTo(
            this.x - this.r * (2 / 3 * Math.cos(this.a) - Math.sin(this.a)),
            this.y + this.r * (2 / 3 * Math.sin(this.a) + Math.cos(this.a))
        );
        ctx.closePath();
        ctx.stroke();

        // Draw thruster fire if thrusting
        if (keys['w'] || keys['W'] || keys['ArrowUp']) {
            ctx.fillStyle = "rgba(255, 100, 0, 0.8)";
            ctx.strokeStyle = "yellow";
            ctx.lineWidth = 1;
            ctx.beginPath();
            // Fire center
            ctx.moveTo(
                this.x - this.r * (1.5 * Math.cos(this.a)),
                this.y + this.r * (1.5 * Math.sin(this.a))
            );
            // Fire left
            ctx.lineTo(
                this.x - this.r * (1.2 * Math.cos(this.a) + 0.8 * Math.sin(this.a)),
                this.y + this.r * (1.2 * Math.sin(this.a) - 0.8 * Math.cos(this.a))
            );
            // Fire right
            ctx.lineTo(
                this.x - this.r * (1.2 * Math.cos(this.a) - 0.8 * Math.sin(this.a)),
                this.y + this.r * (1.2 * Math.sin(this.a) + 0.8 * Math.cos(this.a))
            );
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
    }
}

class Asteroid {
    constructor(x, y, r, xv, yv) {
        this.x = x;
        this.y = y;
        this.r = r;
        this.xv = xv;
        this.yv = yv;
        this.a = Math.random() * 2 * Math.PI; // rotation angle
        this.rotSpeed = Math.random() * 0.05 - 0.025; // rotation speed
        this.numVert = 10 + Math.floor(Math.random() * 10); // number of vertices
        this.offset = []; // vertex offsets
        for (let i = 0; i < this.numVert; i++) {
            this.offset.push(Math.random() * 0.5 + 0.5); // 0.5 to 1.0
        }
    }

    draw() {
        ctx.strokeStyle = "grey";
        ctx.lineWidth = 2;
        ctx.beginPath();

        for (let i = 0; i < this.numVert; i++) {
            let angle = this.a + i * 2 * Math.PI / this.numVert;
            let radius = this.r * this.offset[i];
            let x = this.x + radius * Math.cos(angle);
            let y = this.y + radius * Math.sin(angle);

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.closePath();
        ctx.stroke();
    }

    // New smaller asteroids upon destruction, plus particle generation
    breakUp(asteroids) {
        // Generate debris particles
        for (let k = 0; k < 15; k++) {
            let speed = Math.random() * 80 + 30;
            let angle = Math.random() * 2 * Math.PI;
            let particleXv = speed * Math.cos(angle);
            let particleYv = speed * Math.sin(angle);
            particles.push(new Particle(this.x, this.y, particleXv, particleYv, this.r * 0.15));
        }

        // Generate smaller asteroids
        if (this.r > SHIP_SIZE * 0.8) {
            for (let i = 0; i < 2; i++) {
                let newR = this.r / 2;
                // Speed up smaller fragments
                let speed = (Math.random() * ASTEROID_SPEED + ASTEROID_SPEED / 2) * (1.5 / (this.r/SHIP_SIZE));
                let angle = Math.random() * 2 * Math.PI;
                let newXv = speed * Math.cos(angle);
                let newYv = speed * Math.sin(angle);
                asteroids.push(new Asteroid(this.x, this.y, newR, newXv, newYv));
            }
        }
    }
}

class Bullet {
    constructor(x, y, xv, yv) {
        this.x = x;
        this.y = y;
        this.xv = xv;
        this.yv = yv;
        this.r = 3;
        this.life = BULLET_LIFETIME * FPS; // life in frames
    }

    draw() {
        ctx.fillStyle = "red";
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, 2 * Math.PI);
        ctx.fill();
    }
}

class Particle {
    constructor(x, y, xv, yv, r) {
        this.x = x;
        this.y = y;
        this.xv = xv;
        this.yv = yv;
        this.r = r;
        this.life = PARTICLE_LIFETIME * FPS;
        this.maxLife = this.life;
    }
    draw() {
        // Fade out based on remaining life
        let alpha = this.life / this.maxLife;
        ctx.fillStyle = `rgba(255, 140, 0, ${alpha})`; // Orange/Yellow explosion color
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r * alpha, 0, 2 * Math.PI);
        ctx.fill();
    }
}

// Game Functions
function newGame() {
    score = 0;
    lives = 3;
    level = 0;
    gameOn = true;
    ship = new Ship(canvas.width / 2, canvas.height / 2);
    asteroids = [];
    bullets = [];
    particles = [];
    document.getElementById('restart-btn').innerText = "RESTART GAME";
    newLevel();
}
function newLevel() {
    level++;
    asteroids = [];
    bullets = [];

    // Reset ship position and velocity
    ship.x = canvas.width / 2;
    ship.y = canvas.height / 2;
    ship.xv = 0;
    ship.yv = 0;
    ship.a = Math.PI / 2;
    ship.invulnTime = 0; // Reset invulnerability when level starts
    ship.hyperspaceTime = 0; // Reset hyperspace cooldown

    for (let i = 0; i < level + 2; i++) {
        let x, y;
        // Ensure asteroids don't spawn too close to the ship
        do {
            x = Math.floor(Math.random() * canvas.width);
            y = Math.floor(Math.random() * canvas.height);
        } while (distBetweenPoints(ship.x, ship.y, x, y) < SHIP_SIZE * 5);

        let r = SHIP_SIZE * 2;
        let speed = Math.random() * ASTEROID_SPEED + ASTEROID_SPEED / 2;
        let angle = Math.random() * 2 * Math.PI;
        let xv = speed * Math.cos(angle);
        let yv = speed * Math.sin(angle);
        asteroids.push(new Asteroid(x, y, r, xv, yv));
    }
    showMessage(`LEVEL ${level} START!`, 1500);
}

function hyperspaceJump() {
    ship.hyperspaceTime = HYPERSPACE_COOLDOWN; // Start cooldown

    // Warp ship to a random location
    let newX, newY;
    let safe = false;
    let attempts = 0;

    // Try to find a spot not too close to an asteroid (up to 30 attempts)
    while (!safe && attempts < 30) {
        newX = Math.random() * canvas.width;
        newY = Math.random() * canvas.height;
        safe = true;
        for (let asteroid of asteroids) {
            if (distBetweenPoints(newX, newY, asteroid.x, asteroid.y) < asteroid.r * 2) {
                safe = false;
                break;
            }
        }
        attempts++;
    }

    // Set new position
    ship.x = newX;
    ship.y = newY;
    ship.xv = 0;
    ship.yv = 0;

    // Add small visual/message feedback
    showMessage("HYPERSPACE JUMP!", 800);

    // Immediately put ship into a brief invuln state in case of an unsafe jump
    ship.invulnTime = 0.5 * FPS;
}

function update() {
    if (!gameOn) {
        return;
    }

    const dt = 1 / FPS; // time step

    // 1. Check for next level
    if (asteroids.length === 0) {
        newLevel();
    }

    // 2. Timers update
    if (ship.invulnTime > 0) {
        ship.invulnTime--;
    }
    if (ship.hyperspaceTime > 0) {
        ship.hyperspaceTime--;
    }

    // 3. Ship Movement & Rotation
    // Rotation
    if (keys['d'] || keys['D'] || keys['ArrowRight']) {
        ship.rot = -TURN_SPEED / 180 * Math.PI * dt;
    } else if (keys['a'] || keys['A'] || keys['ArrowLeft']) {
        ship.rot = TURN_SPEED / 180 * Math.PI * dt;
    } else {
        ship.rot = 0;
    }
    ship.a += ship.rot;

    // Thrust
    if (keys['w'] || keys['W'] || keys['ArrowUp']) {
        ship.xv += THRUST_ACCEL * Math.cos(ship.a) * dt;
        ship.yv -= THRUST_ACCEL * Math.sin(ship.a) * dt; // Y axis is inverted
    }

    // Apply friction
    ship.xv *= FRICTION;
    ship.yv *= FRICTION;

    // Update position
    ship.x += ship.xv * dt * FPS; // Scaling velocity by FPS to keep it consistent
    ship.y += ship.yv * dt * FPS;

    // Handle screen wrapping for ship
    if (ship.x < 0) ship.x = canvas.width;
    if (ship.x > canvas.width) ship.x = 0;
    if (ship.y < 0) ship.y = canvas.height;
    if (ship.y > canvas.height) ship.y = 0;

    // 4. Bullet Shooting
    if (keys[' '] && ship.canShoot) {
        // Calculate bullet launch velocity (ship speed + bullet speed)
        let bulletXv = ship.xv + BULLET_SPEED * Math.cos(ship.a);
        let bulletYv = ship.yv - BULLET_SPEED * Math.sin(ship.a);

        // Bullet starting position (from ship's nose)
        let bulletX = ship.x + 4 / 3 * ship.r * Math.cos(ship.a);
        let bulletY = ship.y - 4 / 3 * ship.r * Math.sin(ship.a);

        bullets.push(new Bullet(bulletX, bulletY, bulletXv, bulletYv));
        ship.canShoot = false;
    } else if (!keys[' ']) {
        ship.canShoot = true;
    }

    // 5. Hyperspace Jump
    if ((keys['Shift'] || keys['s'] || keys['S']) && ship.hyperspaceTime === 0) {
        hyperspaceJump();
    }

    // 6. Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        let particle = particles[i];
        particle.x += particle.xv * dt;
        particle.y += particle.yv * dt;
        particle.life--;

        // Apply a little friction to particles
        particle.xv *= FRICTION * 0.98;
        particle.yv *= FRICTION * 0.98;

        // Remove particle if life is over
        if (particle.life <= 0) {
            particles.splice(i, 1);
        }
    }

    // 7. Update Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        let bullet = bullets[i];
        bullet.x += bullet.xv * dt;
        bullet.y += bullet.yv * dt;
        bullet.life--;

        // Wrap bullet around screen
        if (bullet.x < 0) bullet.x = canvas.width;
        if (bullet.x > canvas.width) bullet.x = 0;
        if (bullet.y < 0) bullet.y = canvas.height;
        if (bullet.y > canvas.height) bullet.y = 0;

        // Remove bullet if life is over
        if (bullet.life <= 0) {
            bullets.splice(i, 1);
            continue;
        }

        // Check bullet collision with asteroids
        let hit = false;
        for (let j = asteroids.length - 1; j >= 0; j--) {
            let asteroid = asteroids[j];
            // Collision check (using a slightly smaller collision radius for game feel)
            if (distBetweenPoints(bullet.x, bullet.y, asteroid.x, asteroid.y) < asteroid.r * 0.8) {
                // Collision!
                score += Math.round(5000 / asteroid.r);
                asteroid.breakUp(asteroids);
                asteroids.splice(j, 1);
                hit = true;
                break;
            }
        }
        if (hit) {
            bullets.splice(i, 1);
        }
    }

    // 8. Update Asteroids
    for (let i = asteroids.length - 1; i >= 0; i--) {
        let asteroid = asteroids[i];
        asteroid.x += asteroid.xv * dt;
        asteroid.y += asteroid.yv * dt;
        asteroid.a += asteroid.rotSpeed;

        // Wrap asteroid around screen
        if (asteroid.x < 0 - asteroid.r) asteroid.x = canvas.width + asteroid.r;
        if (asteroid.x > canvas.width + asteroid.r) asteroid.x = 0 - asteroid.r;
        if (asteroid.y < 0 - asteroid.r) asteroid.y = canvas.height + asteroid.r;
        if (asteroid.y > canvas.height + asteroid.r) asteroid.y = 0 - asteroid.r;

        // 9. Ship-Asteroid Collision Check
        // ONLY check collision if NOT invulnerable
        if (gameOn && ship.invulnTime === 0) {
            // Using a slightly smaller collision radius for the ship to be forgiving
            if (distBetweenPoints(ship.x, ship.y, asteroid.x, asteroid.y) < ship.r * 0.8 + asteroid.r * 0.8) {
                // Ship hit!
                lives--;
                if (lives === 0) {
                    gameOver();
                } else {
                    respawnShip();
                }
                break;
            }
        }
    }
}

function respawnShip() {
    ship.x = canvas.width / 2;
    ship.y = canvas.height / 2;
    ship.xv = 0;
    ship.yv = 0;
    ship.a = Math.PI / 2;
    // Set invulnerability timer
    ship.invulnTime = INVULNERABILITY_TIME * FPS;
    showMessage(`SHIP HIT! ${lives} Lives left (Blinking means Invulnerable!)`, 1500);
}

function gameOver() {
    gameOn = false;
    showMessage(`GAME OVER! Final Score: ${score}`, 50000); // long duration until restart
    document.getElementById('restart-btn').innerText = "PLAY AGAIN";
}

// Drawing Functions
function draw() {
    // Background
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw Stars first
    stars.forEach(s => {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
        ctx.fill();
    });

    // Score and Info (responsive font sizing)
    ctx.fillStyle = "#00ffff";
    // Base font scales with canvas width; small screens will get a smaller font.
    const baseFontPx = Math.max(10, Math.round(canvas.width * 0.025)); // ~2.5% of canvas width, min 10px
    ctx.font = `${baseFontPx}px 'Space Mono', monospace`;
    ctx.textAlign = "left";
    const marginX = 20;
    const lineHeight = Math.round(baseFontPx * 1.25);
    const scoreY = marginX > 0 ? (baseFontPx + 8) : baseFontPx + 8;
    ctx.fillText(`SCORE: ${score}`, marginX, scoreY);
    ctx.fillText(`LIVES: ${lives}`, marginX, scoreY + lineHeight);

    // Draw Hyperspace Cooldown status
    ctx.fillStyle = ship.hyperspaceTime === 0 ? "#00FF00" : "#FF5555";
    ctx.textAlign = "left";
    ctx.fillText(`HYPERSPACE: ${ship.hyperspaceTime > 0 ? (ship.hyperspaceTime / FPS).toFixed(1) : 'READY'}`, marginX, scoreY + lineHeight * 2);

    ctx.fillStyle = "#00ffff";
    ctx.textAlign = "right";
    ctx.fillText(`LEVEL: ${level}`, canvas.width - 20, scoreY);

    // Draw Game Objects
    if (gameOn) {
        // Ship Drawing logic with Blinking for Invulnerability
        if (ship.invulnTime > 0) {
            // Blink effect: only draw the ship every 3 frames
            if (ship.invulnTime % 6 < 3) {
                ship.draw();
            }
        } else {
            ship.draw();
        }
    }

    asteroids.forEach(a => a.draw());
    bullets.forEach(b => b.draw());
    particles.forEach(p => p.draw()); // Draw particles over everything else
}

// FIX: Reverted to a standard requestAnimationFrame loop for stability.
function gameLoop() {
    update();
    draw();
    requestAnimationFrame(gameLoop);
}

// Event Handlers for Keyboard
function keydown(e) {
    keys[e.key] = true;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift', 's', 'S'].includes(e.key)) {
        e.preventDefault();
    }
}

function keyup(e) {
    keys[e.key] = false;
}

// Event Handlers for Touch Controls
function handleTouch(elementId, key) {
    const element = document.getElementById(elementId);
    if (element) {
        // Use pointer events for cross-device compatibility (touch/mouse)
        element.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            keys[key] = true;
        });
        element.addEventListener('pointerup', () => {
            keys[key] = false;
        });
        element.addEventListener('pointerleave', () => {
            // Release key if finger/pointer drags off the button
            keys[key] = false;
        });
        element.addEventListener('pointercancel', () => {
            // Handle multi-touch scenarios where an action is interrupted
            keys[key] = false;
        });
    }
}

function setupTouchControls() {
    // Movement and Thrust
    handleTouch('touch-thrust', 'ArrowUp');
    handleTouch('touch-left', 'ArrowLeft');
    handleTouch('touch-right', 'ArrowRight');

    // Fire (Spacebar) and Hyperspace (Shift)
    handleTouch('touch-fire', ' ');
    handleTouch('touch-hyperspace', 'Shift');
}


function resizeCanvas() {
    const gameContainer = document.getElementById('game-container');
    // Canvas should be responsive, but keep a minimum size
    const controlsElement = document.getElementById('controls');
    const controlsHeight = controlsElement ? controlsElement.offsetHeight : 0;
    const availableHeight = window.innerHeight - controlsHeight - 80;

    let newWidth = gameContainer.clientWidth;
    let newHeight = Math.min(newWidth * 0.6, availableHeight);

    // Robust fallback if container width is zero (common in initial load)
    if (newWidth === 0 || newHeight === 0) {
        newWidth = 800;
        newHeight = 480;
    }

    canvas.width = newWidth;
    canvas.height = newHeight;

    // Re-initialize stars to fill the new dimensions
    if (canvas.width > 0 && canvas.height > 0) {
        initializeStars();
    }

    // --- Responsive scaling for ship/asteroids/score ---
    // Scale ship size as a proportion of canvas width, clamped to sensible bounds.
    // On very small screens this will make the ship/asteroids and HUD smaller.
    SHIP_SIZE = Math.max(10, Math.min(36, Math.round(canvas.width * 0.035)));

    // If a ship already exists, update its radius so it redraws at the new size.
    if (ship) {
        ship.r = SHIP_SIZE / 2;
    }
}

// Main initialization
async function init() {
    // 1. Firebase Auth Setup (Mandatory Boilerplate)
    if (firebaseConfig) {
        try {
            const app = initializeApp(firebaseConfig);
            auth = getAuth(app);
            if (initialAuthToken) {
                await signInWithCustomToken(auth, initialAuthToken);
            } else {
                await signInAnonymously(auth);
            }
            userId = auth.currentUser?.uid || 'anon';
            console.log("Firebase Auth initialized. User ID:", userId);
        } catch (error) {
            console.error("Firebase Auth initialization failed (this is expected if running outside canvas environment):", error);
        }
    } else {
        console.log("Firebase config not available. Running game without persistence.");
    }

    // 2. Game Setup
    canvas = document.getElementById('game-canvas');
    ctx = canvas.getContext('2d');

    // Set up responsiveness and guarantee a visible size
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas(); // Initial size calculation

    // Event listeners for game control
    document.addEventListener('keydown', keydown);
    document.addEventListener('keyup', keyup);

    // Setup touch controls for mobile buttons
    setupTouchControls();

    // Attach newGame function to the button click event programmatically
    document.getElementById('restart-btn').addEventListener('click', newGame);

    // Start the game
    newGame();
    requestAnimationFrame(gameLoop);
}

// Execute initialization when the window loads
window.onload = init;
