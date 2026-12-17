let immersiveMode=true;
"use strict";

// ==========================================
// HISTORIA: THE BATTLE OF LOVE
// Main Game Engine - HD Character Integration
// ==========================================

// 1. CANVAS SETUP
const canvas = document.getElementById("gameCanvas");
if (!canvas) throw new Error('Canvas element #gameCanvas was not found.');
const ctx = canvas.getContext("2d");

let W = 0, H = 0, dpr = 1;
let cameraX = 0, lastTime = 0, gameTime = 0;
const gravity = 1500;

// 2. WORLD SETTINGS
const world = { width: 10000, ground: 0 };
const platforms=[];
// 3. PLAYER
const player = {
    x: 120, y: 0,
    width: 34, height: 58, // physics hitbox; artwork is drawn larger
    vx: 0, vy: 0,
    speed: 240, jumpPower: 560,
    jumps: 0, maxJumps: 2,
    grounded: false, facing: 1,
    health: 100, maxHealth: 100,
    invincible: 0,
    damageTimer: 0,
    dead: false
};

// 4. ENEMY SYSTEM
// Physics hitboxes stay compact; illustrated Imp artwork is drawn larger.
const enemies = [];
let nextEnemyId = 1;

const IMP_CONFIG = {
    width: 42, height: 48,
    maxHealth: 50, damage: 8,
    speed: 65, patrolSpeed: 28,
    noticeRange: 430, attackRange: 66,
    attackCooldown: 1.8, attackDuration: 0.52,
    retreatDuration: 0.5
};

function spawnImp(x, options = {}) {
    const width = IMP_CONFIG.width;
    const patrolRadius = options.patrolRadius || 115;
    const enemy = {
        id: nextEnemyId++,
        type: "imp",
        x: Math.max(0, Math.min(world.width - width, x)),
        y: world.ground - IMP_CONFIG.height,
        width, height: IMP_CONFIG.height,
        vx: 0, vy: 0,
        health: IMP_CONFIG.maxHealth,
        maxHealth: IMP_CONFIG.maxHealth,
        damage: IMP_CONFIG.damage,
        alive: true,
        facing: -1,
        state: "patrol",
        stateTimer: 0,
        attackCooldown: Math.random() * 0.35,
        attackLanded: false,
        flash: 0,
        hurtTimer: 0,
        deathTimer: 0,
        jumpCooldown: 0,
        grounded: true,
        animTime: Math.random() * 2,
        patrolMin: Math.max(0, x - patrolRadius),
        patrolMax: Math.min(world.width - width, x + patrolRadius),
        patrolDirection: Math.random() < 0.5 ? -1 : 1
    };
    enemies.push(enemy);
    return enemy;
}


const FLYER_CONFIG = {
    // Phantom is intentionally bird-sized: clearly smaller than Historia.
    width: 36, height: 30, maxHealth: 78, damage: 11,
    speed: 104, noticeRange: 520, attackRange: 84,
    attackCooldown: 2.8, attackDuration: 0.62
};
const BRUTE_CONFIG = {
    width: 76, height: 82, maxHealth: 450, damage: 24,
    speed: 34, noticeRange: 500, attackRange: 105,
    attackCooldown: 5.0, attackDuration: 0.9
};

function spawnEnemy(type, x) {
    // "phantom" is the design name; "flyer" remains an internal alias for old saves/tools.
    if (type === "phantom") type = "flyer";
    if (type !== "flyer" && type !== "brute") {
        console.warn("HISTORIA: Unknown enemy type:", type);
        return null;
    }
    const cfg = type === "flyer" ? FLYER_CONFIG : BRUTE_CONFIG;
    const enemy = {
        id: nextEnemyId++, type, x: Math.max(0, Math.min(world.width - cfg.width, x)),
        y: type === "flyer" ? world.ground - 190 : world.ground - cfg.height,
        width: cfg.width, height: cfg.height, vx: 0, vy: 0,
        health: cfg.maxHealth, maxHealth: cfg.maxHealth, damage: cfg.damage,
        alive: true, facing: -1, state: "patrol", stateTimer: 0,
        attackCooldown: type === "brute" ? 1.5 : 0.8,
        attackLanded: false, flash: 0, hurtTimer: 0, deathTimer: 0,
        grounded: type !== "flyer", animTime: Math.random() * 2,
        patrolMin: Math.max(0, x - 170), patrolMax: Math.min(world.width - cfg.width, x + 170),
        patrolDirection: Math.random() < 0.5 ? -1 : 1,
        homeY: world.ground - (type === "flyer" ? 190 : cfg.height),
        regenDelay: 0
    };
    enemies.push(enemy);
    return enemy;
}

function damageEnemy(enemy, amount, knockback = 130) {
    if (!enemy || !enemy.alive) return;
    amount=imbueHit(enemy,amount,knockback)
    enemy.health = Math.max(0, enemy.health - amount);
    if(!enemy.isBoss){enemy.attackLanded=true;enemy.attackCooldown=Math.max(enemy.attackCooldown||0,1.08);enemy.next=gameTime+1.6;haz=haz.filter(z=>z.source!==enemy)}
    else if(gameTime>(enemy.breath||0)){enemy.stun=.32;enemy.breath=gameTime+1.25}
    cue(knockback===190?'shatter':'metal',.75)
    if(enemy.health)cue('hit',.54,enemy.type==='brute'?.55:1.12)
    enemy.flash = 0.2;
    enemy.regenDelay = 4.0;
    enemy.vx = player.facing * knockback;
    if (enemy.health <= 0) {
        enemy.alive = false;
        enemy.state = "death";
        enemy.deathTimer = 0;
        enemy.vx = 0;
        enemy.vy = 0;
        if (!enemy.rewardGranted) {

            reward(enemy);
        }
    } else {
        // Damage interruption: an enemy cannot continue or start an attack while staggered.
        enemy.state = "damage";
        enemy.hurtTimer = (enemy.type === "brute" ? .84 : .68)+(enemy.frost||0);
        enemy.hurtDuration = enemy.hurtTimer;
        enemy.stateTimer = 0;
    }
}

function updateLoot(dt) {
    lootDrops=lootDrops.filter(d=>(d.t+=dt)<1.26)
    for (let i = effects.length - 1; i >= 0; i--) {
        effects[i].life -= dt;
        if (effects[i].life <= 0) effects.splice(i, 1);
    }
}

// 5. INPUT AND COMBAT
const input = { left: false, right: false };
const combat = {
    attacking: false,
    attackDuration: 0,
    attackTotal: 0.44,
    cooldown: 0,
    damage: 25,
    range: 115,
    hitApplied: false
};
const magic = {
    cooldown: 0, cooldownMax: 1.15, damage: 58, speed: 620,
    projectiles: []
};
const activeTouches = new Map();



// 6. CHARACTER ART LOADER
// The processed folder must be at asset/characters/processed/.
const characterFrames = {
    idle: [], run: [], jump: [], attack: [], damage: [], death: []
};
const frameCounts = { idle: 4, run: 8, jump: 16, attack: 8, damage: 13, death: 5 };
let loadedFrameCount = 0;
let failedFrameCount = 0;
const totalFrameCount = Object.values(frameCounts).reduce((a, b) => a + b, 0);

function loadCharacterFrames() {
    Object.keys(frameCounts).forEach(type => {
        for (let i = 0; i < frameCounts[type]; i++) {
            const img = new Image();
            img.onload = () => { loadedFrameCount++; };
            img.onerror = () => {
                failedFrameCount++;
                console.warn("Could not load character frame:", img.src);
            };
            img.src = `asset/characters/processed/${type}_${i}.png`;
            characterFrames[type].push(img);
        }
    });
}
loadCharacterFrames();

function getFrame(type, index) {
    const frames = characterFrames[type];
    if (!frames || !frames.length) return null;
    const img = frames[Math.max(0, Math.min(index, frames.length - 1))];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
}

// 8. PLAYER MOVEMENT
function jump() {
    if (player.dead || player.jumps >= player.maxJumps) return;
    player.vy = -player.jumpPower;
    player.jumps++;ride=null;cue('jump',1,player.jumps===1?1:1.28);
    player.grounded = false;
}

function takeDamage(amount) {
    if(shield>0){cue('metal',.45);react12(1)}else if(!player.dead&&player.invincible<=0){amount*=react12(2)};if (shield>0 || player.dead || player.invincible > 0) return;
    const mitigation = Math.min(0.45, (progression.armourLevel || 0) * 0.06);
    amount = armour13(Math.max(1,Math.round(amount*(1-mitigation))));
    if(notice==='Health full'||notice==='Health restored')timer=0;player.health = Math.max(0, player.health - amount);
    player.invincible = s.socket[2]===1?1.4:.7;
    cue(player.health?'hurt':'death');player.damageTimer = 0.62;
    if (player.health <= 0) {
        player.dead = true;
        player.deathStart = gameTime;
        player.vx = 0;
        player.vy = 0;
    }
}

function attack() {
    if (player.dead || combat.cooldown > 0) return;
    combat.attacking = true;
    combat.attackDuration = combat.attackTotal;
    combat.cooldown = .45 - gear().speed;
    combat.hitApplied = false;
}

function applyPlayerAttackHits() {
    const playerCenter = player.x + player.width / 2;
    let hitCount = 0;

    // A sword swing can hit every Imp caught in its forward arc.
    for (const enemy of enemies) {
        if (!enemy.alive) continue;
        const enemyCenter = enemy.x + enemy.width / 2;
        const dx = enemyCenter - playerCenter;
        const facingEnemy = (dx >= 0 && player.facing === 1) ||
            (dx < 0 && player.facing === -1);
        const verticalDistance = Math.abs((enemy.y + enemy.height / 2) -
            (player.y + player.height / 2));

        if (Math.abs(dx) <= combat.range && facingEnemy && verticalDistance < 86) {
            damageEnemy(enemy, combat.damage, enemy.type === "brute" ? 90 : 145);
            hitCount++;
        }
    }
    return hitCount;
}


function castMagicBlast() {
    if (player.dead || magic.cooldown > 0) return;
    magic.cooldown = magic.cooldownMax;
    magic.projectiles.push({
        x: player.x + player.width / 2 + player.facing * 34,
        y: player.y + player.height * 0.43,
        vx: player.facing * magic.speed,
        life: 1.35, age: 0, facing: player.facing, hitIds: [],spell:s.spell||0
    });
    if(s.spell===2){
      let p=magic.projectiles.at(-1)
      magic.projectiles.push({...p,x:P.x+17-34*P.facing,facing:-p.facing,vx:-p.vx,hitIds:[]})
    }
}

function updateMagic(dt) {
    magic.cooldown = Math.max(0, magic.cooldown - dt);
    for (let i = magic.projectiles.length - 1; i >= 0; i--) {
        const shot = magic.projectiles[i];
        shot.age += dt;
        shot.life -= dt;
        shot.x += shot.vx * dt;
        let hit = false;
        for (const enemy of enemies) {
            if (!enemy.alive || shot.hitIds.includes(enemy.id)) continue;
            const ex = enemy.x + enemy.width / 2;
            const ey = enemy.y + enemy.height / 2;
            if (Math.abs(ex - shot.x) < enemy.width * 0.55 + 28 &&
                Math.abs(ey - shot.y) < enemy.height * 0.55 + 28) {
                damageEnemy(enemy, shot.spell===1?Math.round(magic.damage*.9):magic.damage, 190);
                shot.hitIds.push(enemy.id);
                hit = true;
            }
        }
        if ((hit&&shot.spell!==1) || shot.life <= 0 || shot.x < cameraX - 80 || shot.x > cameraX + W + 80) {
            magic.projectiles.splice(i, 1);
        }
    }
}

function drawMagicBlast() {
    for (const shot of magic.projectiles) {
        const frame = Math.min(15, Math.floor(shot.age / 0.055));
        const img = magicFrames[frame];
        if (img && img.complete && img.naturalWidth) {
            ctx.save();
            ctx.translate(shot.x, shot.y);
            ctx.scale(shot.facing, 1);
            ctx.drawImage(img, -54, -42, 108, 84);
            ctx.restore();
        } else {
            ctx.save();
            ctx.translate(shot.x, shot.y);
            ctx.shadowColor = "#b54dff"; ctx.shadowBlur = 24;
            const pulse = 16 + Math.sin(gameTime * 25) * 3;
            const grad = ctx.createRadialGradient(0,0,2,0,0,pulse);
            grad.addColorStop(0,"#ffffff"); grad.addColorStop(.35,"#f5aaff");
            grad.addColorStop(1,"rgba(115,35,255,0)");
            ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0,0,pulse,0,Math.PI*2); ctx.fill();
            ctx.restore();
        }
    }
}

function updateCombat(dt) {
    combat.cooldown = Math.max(0, combat.cooldown - dt);
    updateMagic(dt);
    const previousDuration = combat.attackDuration;
    combat.attackDuration = Math.max(0, combat.attackDuration - dt);
    combat.attacking = combat.attackDuration > 0;

    // Apply damage once during the middle of the sword animation.
    if (combat.attacking && !combat.hitApplied &&
        previousDuration > combat.attackTotal * 0.68 &&
        combat.attackDuration <= combat.attackTotal * 0.68) {
        applyPlayerAttackHits();
        combat.hitApplied = true;
    }

    player.invincible = Math.max(0, player.invincible - dt);
    player.damageTimer = Math.max(0, player.damageTimer - dt);
}

// Full Imp AI: patrol, chase, attack, retreat, damage and death.
function updateOneEnemy(enemy, dt) {
    enemy.animTime += dt;
    enemy.flash = Math.max(0, enemy.flash - dt);
    enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    enemy.regenDelay = Math.max(0, (enemy.regenDelay || 0) - dt);

    if (!enemy.alive) { enemy.deathTimer += dt; return; }
    // Slow regeneration begins only after a quiet period without being hit.
    if (enemy.regenDelay <= 0 && enemy.health < enemy.maxHealth) {
        enemy.health = Math.min(enemy.maxHealth, enemy.health + (enemy.type === "brute" ? 2.2 : 1.25) * dt);
    }
    if (player.dead) { enemy.vx = 0; return; }

    const cfg = enemy.type === "imp" ? IMP_CONFIG :
        enemy.type === "flyer" ? FLYER_CONFIG : BRUTE_CONFIG;
    const pcx = player.x + player.width / 2;
    const ecx = enemy.x + enemy.width / 2;
    const dx = pcx - ecx;
    const distance = Math.abs(dx);
    enemy.facing = dx >= 0 ? 1 : -1;

    if (enemy.type === "flyer") {
        enemy.y = enemy.homeY + Math.max(0,1-distance/350)*119 + Math.sin(enemy.animTime * 2.2) * 18;
        enemy.grounded = false;
    }

    if (enemy.state === "damage") {
        enemy.hurtTimer -= dt;
        enemy.x += enemy.vx * dt;
        enemy.vx *= Math.max(0, 1 - dt * 6);
        if (enemy.hurtTimer <= 0) {
            enemy.state = distance <= cfg.noticeRange ? "chase" : "patrol";
        }
    } else if (enemy.state === "attack") {
        enemy.stateTimer -= dt;
        enemy.vx = 0;
        if (!enemy.attackLanded && enemy.stateTimer <= cfg.attackDuration * 0.34) {
            enemy.attackLanded = true;
            const range = cfg.attackRange + 16;
            const sameLevel = enemy.type === "flyer"
                ? Math.abs((player.y + player.height * 0.5) - (enemy.y + enemy.height * 0.5)) < 125
                : Math.abs((player.y + player.height) - (enemy.y + enemy.height)) < 90;
            if (distance <= range && sameLevel) takeDamage(enemy.damage);
        }
        if (enemy.stateTimer <= 0) {
            enemy.state = "retreat";
            enemy.stateTimer = enemy.type === "brute" ? 0.72 : 0.48;
            enemy.attackCooldown = cfg.attackCooldown;
        }
    } else if (enemy.state === "retreat") {
        enemy.stateTimer -= dt;
        enemy.vx = -enemy.facing * cfg.speed * 0.45;
        enemy.x += enemy.vx * dt;
        if (enemy.stateTimer <= 0) enemy.state = distance <= cfg.noticeRange ? "chase" : "patrol";
    } else if (distance <= cfg.attackRange && enemy.attackCooldown <= 0) {
        const verticalOK = enemy.type === "flyer"
            ? Math.abs((player.y + player.height * 0.5) - (enemy.y + enemy.height * 0.5)) < 150
            : Math.abs((player.y + player.height) - (enemy.y + enemy.height)) < 92;
        if (verticalOK) {
            enemy.state = "attack";cue(enemy.type+"Atk");
            enemy.stateTimer = cfg.attackDuration;
            enemy.attackLanded = false;
            enemy.vx = 0;
        } else {
            enemy.state = "chase";
            enemy.vx = Math.sign(dx) * cfg.speed;
            enemy.x += enemy.vx * dt;
        }
    } else if (distance <= cfg.noticeRange) {
        enemy.state = "chase";
        enemy.vx = Math.sign(dx) * cfg.speed;
        enemy.x += enemy.vx * dt;
    } else if (enemy.type !== "flyer") {
        enemy.state = "patrol";
        if (enemy.x <= enemy.patrolMin) enemy.patrolDirection = 1;
        if (enemy.x >= enemy.patrolMax) enemy.patrolDirection = -1;
        enemy.vx = enemy.patrolDirection * (enemy.type === "imp" ? IMP_CONFIG.patrolSpeed : cfg.speed * 0.55);
        enemy.facing = enemy.patrolDirection;
        enemy.x += enemy.vx * dt;
    } else {
        enemy.state = "patrol";
        enemy.vx = 0;
    }

    if (enemy.type !== "flyer" && !enemy.grounded) {
        enemy.vy += gravity * dt;
        enemy.y += enemy.vy * dt;
        if (enemy.y + enemy.height >= world.ground) {
            enemy.y = world.ground - enemy.height;
            enemy.vy = 0;
            enemy.grounded = true;
        }
    }
    enemy.x = Math.max(0, Math.min(world.width - enemy.width, enemy.x));
}

function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        if(enemy.alive&&enemy.burn>0){
 enemy.burn-=dt;enemy.scorch-=dt
 if(enemy.scorch<=0){enemy.scorch=.38;enemy.health=Math.max(1,enemy.health-3);enemy.glint=gameTime+.22;enemy.aura=0}
 }
 if(enemy.isBoss) bossAI(enemy,dt); else updateOneEnemy(enemy,dt);
        // Let the full death animation play, then clear the defeated Imp.
        if (!enemy.alive && enemy.deathTimer > (enemy.isBoss ? 1.8 : 1.12)) {
            enemies.splice(i, 1);
        }
    }
}

// 11. BACKGROUND — animated atmosphere and layered parallax scenery
// 13. HISTORIA CHARACTER ANIMATION
function getHistoriaAnimation() {
    if (player.dead) {
        const index = Math.min(4, Math.floor((gameTime - player.deathStart) / 0.24));
        return { type: "death", index };
    }
    if (player.damageTimer > 0) {
        const elapsed = 0.62 - player.damageTimer;
        return { type: "damage", index: Math.min(12, Math.floor(elapsed / 0.047)) };
    }
    if (combat.attacking) {
        return { type: "attack", index: Math.min(7, Math.floor((combat.attackTotal - combat.attackDuration) / (combat.attackTotal / 8))) };
    }
    if (!player.grounded) {
        if (player.vy < 0) {
            const progress = Math.max(0, Math.min(1, 1 - Math.abs(player.vy) / player.jumpPower));
            return { type: "jump", index: Math.min(7, Math.floor(progress * 8)) };
        }
        const fallProgress = Math.max(0, Math.min(1, player.vy / 850));
        return { type: "jump", index: 8 + Math.min(7, Math.floor(fallProgress * 8)) };
    }
    if (Math.abs(player.vx) > 5) {
        return { type: "run", index: Math.floor(gameTime / 0.085) % 8 };
    }
    return { type: "idle", index: Math.floor(gameTime / 0.24) % 4 };
}

function drawFallbackHistoria() {
    // Used only if processed PNGs have not been copied into the project yet.
    ctx.fillStyle = "#342438";
    ctx.beginPath(); ctx.arc(0, 12, 14, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#e6b99b";
    ctx.beginPath(); ctx.arc(0, 12, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#29202b"; ctx.fillRect(3, 10, 2, 2);
    ctx.fillStyle = "#8e416b";
    ctx.beginPath(); ctx.moveTo(-9, 24); ctx.lineTo(9, 24); ctx.lineTo(16, 54); ctx.lineTo(-16, 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e6c47d"; ctx.fillRect(-2, 28, 4, 23);
    ctx.fillStyle = "#dfb99d"; ctx.fillRect(-9, 53, 7, 5); ctx.fillRect(3, 53, 7, 5);
}


function drawHistoria() {
    const anim = getHistoriaAnimation();
    const x = player.x + player.width / 2;
    const footY = player.y + player.height;
    // Character artwork is intentionally scaled down against the world scenery.
    const spriteW = 100;
    const spriteH = 112;
    const img = getFrame(anim.type, anim.index);

    ctx.save();
    ctx.translate(x, footY);
    ctx.scale(player.facing, 1);

    if (player.invincible > 0 && Math.floor(gameTime * 18) % 2 === 0) {
        ctx.globalAlpha = 0.55;
    }

    if (img) {
        // The extracted frames share a 400x450 transparent canvas and a common foot baseline.
        ctx.drawImage(img, -spriteW / 2, -spriteH + 6, spriteW, spriteH);
    } else {
        ctx.save();
        ctx.scale(1.35, 1.35);
        drawFallbackHistoria();
        ctx.restore();
    }

    
    ctx.restore();
}

// 14. ILLUSTRATED IMP DRAWING — load and play the supplied state-specific PNG frames.
const impFrames = { idle: [], run: [], jump: [], attack: [], damage: [], death: [] };
const impFrameCounts = { idle: 4, run: 4, jump: 4, attack: 4, damage: 4, death: 4 };
let loadedImpFrames = 0;
let failedImpFrames = 0;
let impBaseArt = null;
const totalImpFrames = Object.values(impFrameCounts).reduce((sum, count) => sum + count, 0);

function loadImpFrames() {
    for (const state of Object.keys(impFrameCounts)) {
        for (let i = 0; i < impFrameCounts[state]; i++) {
            const img = new Image();
            img.onload = () => { loadedImpFrames++; };
            img.onerror = () => {
                failedImpFrames++;
                console.warn("HISTORIA: Could not load Imp frame:", img.src);
            };
            img.src = new URL(`asset/enemies/imp/${state}_${i}.png`, document.baseURI).href;
            impFrames[state].push(img);
            if (state === "idle" && i === 0) impBaseArt = img;
        }
    }
}
loadImpFrames();

function getImpFrame(state, index) {
    const frames = impFrames[state] || impFrames.idle;
    if (!frames || frames.length === 0) return null;
    const safeIndex = Math.max(0, Math.min(index, frames.length - 1));
    const frame = frames[safeIndex];
    if (frame && frame.complete && frame.naturalWidth > 0) return frame;
    return impBaseArt && impBaseArt.complete && impBaseArt.naturalWidth > 0 ? impBaseArt : null;
}

function getImpAnimation(enemy) {
    let state = enemy.state;
    if (state === "patrol" || state === "chase" || state === "retreat") {
        if (!enemy.grounded) state = "jump";
        else if (Math.abs(enemy.vx) > 12) state = "run";
        else state = "idle";
    }
    if (state === "damage") {
        const duration = enemy.hurtDuration || 0.34;
        const progress = Math.max(0, Math.min(0.999, (duration - enemy.hurtTimer) / duration));
        return { state, frame: Math.floor(progress * 4) };
    }
    if (state === "attack") {
        const progress = Math.max(0, Math.min(0.999, (IMP_CONFIG.attackDuration - enemy.stateTimer) / IMP_CONFIG.attackDuration));
        return { state, frame: Math.floor(progress * 4) };
    }
    if (state === "death") {
        return { state, frame: Math.min(3, Math.floor(enemy.deathTimer / 0.22)) };
    }
    const speed = state === "run" ? 0.12 : state === "jump" ? 0.17 : 0.26;
    return { state, frame: Math.floor(enemy.animTime / speed) % 4 };
}

function drawFallbackImp(enemy) {
    // Detailed vector fallback in case an image frame is still loading.
    const x = 0, y = 0;
    ctx.fillStyle = enemy.flash > 0 ? "#fff" : "#501b29";
    ctx.beginPath();
    ctx.ellipse(x, y - 28, 22, 28, -0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7e2634";
    ctx.beginPath();
    ctx.moveTo(-15, -47); ctx.lineTo(-25, -70); ctx.lineTo(-4, -55);
    ctx.moveTo(9, -49); ctx.lineTo(22, -70); ctx.lineTo(20, -43);
    ctx.fill();
    ctx.fillStyle = "#ff8b28";
    ctx.shadowColor = "#ff4b16"; ctx.shadowBlur = 10;
    ctx.fillRect(5, -39, 6, 4);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#25131d";
    ctx.fillRect(-18, -5, 13, 13); ctx.fillRect(5, -5, 13, 13);
    ctx.strokeStyle = "#28121b"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-15, -20); ctx.lineTo(-29, -7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, -20); ctx.lineTo(27, -9); ctx.stroke();
}


// 14B. REAL BRUTE + PHANTOM SPRITE FRAME LOADERS
// Brute: 0-3 idle, 4-7 run, 8-11 attack, 12-15 hurt, 16-19 death.
// Phantom: 0-3 hover, 4-7 fly, 8-11 attack, 12-15 dissolve/death.
const specialEnemyFrames = { brute: [], phantom: [] };
let loadedSpecialEnemyFrames = 0;
let failedSpecialEnemyFrames = 0;
function loadSpecialEnemyFrames() {
    for (const type of ["brute", "phantom"]) {
        const count = type === "brute" ? 20 : 16;
        for (let i = 0; i < count; i++) {
            const img = new Image();
            img.onload = () => { loadedSpecialEnemyFrames++; };
            img.onerror = () => {
                failedSpecialEnemyFrames++;
                console.warn("HISTORIA: Could not load " + type + " frame:", img.src);
            };
            img.src = new URL(`asset/enemies/${type}/frame_${String(i).padStart(2, "0")}.png`, document.baseURI).href;
            specialEnemyFrames[type].push(img);
        }
    }
}
loadSpecialEnemyFrames();

function getSpecialEnemyFrame(enemy) {
    const type = enemy.type === "flyer" ? "phantom" : "brute";
    let index = 0;
    if (enemy.state === "death") {
        const start = type === "brute" ? 16 : 12;
        index = start + Math.min(3, Math.floor(enemy.deathTimer / (type === "brute" ? 0.24 : 0.25)));
    } else if (enemy.state === "damage") {
        if (type === "brute") index = 12 + Math.min(3, Math.floor((1 - enemy.hurtTimer / (enemy.hurtDuration || 0.58)) * 4));
        else index = 10 + Math.min(1, Math.floor((1 - enemy.hurtTimer / (enemy.hurtDuration || 0.34)) * 2));
    } else if (enemy.state === "attack") {
        const duration = type === "brute" ? BRUTE_CONFIG.attackDuration : FLYER_CONFIG.attackDuration;
        const progress = Math.max(0, Math.min(0.999, 1 - enemy.stateTimer / duration));
        index = 8 + Math.floor(progress * 4);
    } else if (type === "brute") {
        const moving = enemy.state === "chase" || enemy.state === "patrol" || enemy.state === "retreat";
        index = moving && Math.abs(enemy.vx) > 5 ? 4 + (Math.floor(enemy.animTime / 0.14) % 4) : Math.floor(enemy.animTime / 0.28) % 4;
    } else {
        const moving = enemy.state === "chase" || enemy.state === "retreat";
        index = moving ? 4 + (Math.floor(enemy.animTime / 0.13) % 4) : Math.floor(enemy.animTime / 0.24) % 4;
    }
    const frames = specialEnemyFrames[type];
    const img = frames && frames[index];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
}

function drawSpecialEnemy(enemy) {
    const cx = enemy.x + enemy.width / 2;
    const footY = enemy.y + enemy.height;
    const phantom = enemy.type === "flyer";
    const deadProgress = enemy.state === "death" ? Math.min(1, enemy.deathTimer / (phantom ? 1.0 : 1.05)) : 0;
    const img = getSpecialEnemyFrame(enemy);

    ctx.save();
    ctx.translate(cx, footY);
    ctx.scale(enemy.facing, 1);
    if (enemy.flash > 0 && Math.floor(gameTime * 30) % 2 === 0) ctx.globalAlpha = 0.55;
    if (enemy.state === "death") {
        ctx.globalAlpha *= Math.max(0, 1 - deadProgress);
        ctx.translate(0, deadProgress * (phantom ? 15 : 8));
        ctx.rotate((phantom ? 0.12 : 0.16) * deadProgress);
    }

    if (img) {
        if (phantom) {
            const hover = Math.sin(enemy.animTime * 2.4) * 5;
            const lunge = enemy.state === "attack" ? Math.sin((1 - enemy.stateTimer / FLYER_CONFIG.attackDuration) * Math.PI) * 12 : 0;
            ctx.translate(lunge, hover - 34);
            // Artwork height is ~58% of Historia's full character sprite.
            ctx.drawImage(img, -36, -35, 72, 70);
        } else {
            const moving = enemy.state === "chase" || enemy.state === "patrol" || enemy.state === "retreat";
            const bob = moving ? Math.abs(Math.sin(enemy.animTime * 9)) * 2.5 : Math.sin(enemy.animTime * 2) * 1.2;
            const lunge = enemy.state === "attack" ? Math.sin((1 - enemy.stateTimer / BRUTE_CONFIG.attackDuration) * Math.PI) * 8 : 0;
            ctx.translate(lunge, bob);
            const scale = enemy.isBoss ? 1.18 : 1;
            ctx.drawImage(img, -63 * scale, -122 * scale, 126 * scale, 122 * scale);
        }
    } else {
        // Keep a visible silhouette while PNG frames finish loading.
        ctx.globalAlpha *= 0.75;
        ctx.fillStyle = phantom ? "#4a2870" : "#512b36";
        ctx.beginPath();
        ctx.ellipse(0, phantom ? -65 : -42, phantom ? 24 : 31, phantom ? 34 : 40, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    if (enemy.state === "attack" && enemy.alive) {
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = phantom ? "rgba(170,90,255,0.9)" : "rgba(255,100,45,0.9)";
        ctx.lineWidth = phantom ? 4 : 6;
        ctx.beginPath();
        ctx.arc(phantom ? 18 : 30, phantom ? -90 : -55, phantom ? 34 : 42, -1.0, 0.85);
        ctx.stroke();
    }
    ctx.restore();
}

function drawEnemyNameplate(enemy) {
    const cx = enemy.x + enemy.width / 2;
    const barW = enemy.type === "brute" ? 68 : 52;
    const barY = enemy.y - 13;
    ctx.fillStyle = "rgba(12,9,15,0.9)";
    ctx.fillRect(cx - barW/2 - 2, barY - 2, barW + 4, 9);
    ctx.fillStyle = "#401820"; ctx.fillRect(cx - barW/2, barY, barW, 5);
    ctx.fillStyle = enemy.type === "brute" ? "#b52c42" : "#d94c42";
    ctx.fillRect(cx - barW/2, barY, barW * (enemy.health/enemy.maxHealth), 5);
    ctx.fillStyle="#f4dfb6"; ctx.font="9px Georgia"; ctx.textAlign="center";
    ctx.fillText(enemy.isBoss ? (enemy.bossName || "CHAPTER BOSS") : enemy.type === "brute" ? "ABYSS BRUTE" : "PHANTOM", cx, barY - 4);
    if (enemy.type === "brute" && enemy.attackCooldown > 0) {
        ctx.fillStyle = "#f1c77a";
        ctx.font = "8px Arial";
        ctx.fillText("ATTACK IN " + enemy.attackCooldown.toFixed(1) + "s", cx, barY - 14);
    }
}

function drawEnemy(enemy) {
    if (enemy.type !== "imp") {
        drawSpecialEnemy(enemy);
        if (enemy.alive) drawEnemyNameplate(enemy);
        return;
    }
    const anim = getImpAnimation(enemy);
    const img = getImpFrame(anim.state, anim.frame);
    const centerX = enemy.x + enemy.width / 2;
    const footY = enemy.y + enemy.height;

    ctx.save();
    ctx.translate(centerX, footY);
    ctx.scale(enemy.facing, 1);

    if (enemy.flash > 0 && Math.floor(gameTime * 35) % 2 === 0) {
        ctx.globalAlpha = 0.62;
    }

    // Red-orange aura while attacking.
    if (enemy.state === "attack") {
        ctx.fillStyle = "rgba(255,75,25,0.18)";
        ctx.beginPath(); ctx.arc(0, -48, 46, 0, Math.PI * 2); ctx.fill();
    }

    if (img) {
        // Smaller zombie-like silhouette; subtle state motion keeps the single
        // supplied illustration lively until full frame sets are added.
        let bob = Math.sin(enemy.animTime * (enemy.state === "chase" || enemy.state === "patrol" ? 5 : 2.2)) * 1.8;
        let lean = 0;
        let scaleY = 1;
        if (enemy.state === "attack") { lean = -0.12; scaleY = 1.04; }
        else if (enemy.state === "damage") { lean = 0.10; scaleY = 0.96; }
        else if (enemy.state === "death") { lean = 0.48; scaleY = Math.max(0.12, 1 - enemy.deathTimer * 1.35); }
        else if (enemy.state === "chase" || enemy.state === "patrol") { lean = Math.sin(enemy.animTime * 5) * 0.035; }
        ctx.translate(0, bob);
        ctx.rotate(lean);
        ctx.scale(1, scaleY);
        ctx.drawImage(img, -27, -57, 54, 57);
    } else {
        drawFallbackImp(enemy);
    }
    ctx.restore();

    // Individual enemy health bar and compact nameplate.
    if (enemy.alive) {
        const barW = 48;
        const barX = centerX - barW / 2;
        const barY = enemy.y - 12;
        ctx.fillStyle = "rgba(12,9,15,0.88)";
        ctx.fillRect(barX - 2, barY - 2, barW + 4, 8);
        ctx.fillStyle = "#3b1a20";
        ctx.fillRect(barX, barY, barW, 4);
        ctx.fillStyle = "#e64b3f";
        ctx.fillRect(barX, barY, barW * (enemy.health / enemy.maxHealth), 4);
        ctx.fillStyle = "#f2d6a0";
        ctx.font = "9px Georgia";
        ctx.textAlign = "center";
        ctx.fillText("IMP", centerX, barY - 4);
    }
}

// 14B. MAGIC BLAST PNG FRAMES (16 individual transparent PNGs)
const magicFrames = [];
for (let i = 0; i < 16; i++) {
    const img = new Image();
    img.src = `asset/effects/magic-blast/frame_${String(i).padStart(2,"0")}.png`;
    magicFrames.push(img);
}


const chapters=[
['The Royal Kingdom','Corrupted Warden',5,'Elder Iven','The west fire lies beyond the three woodland carvings. Light it, then cross to the river beacon. Drain the mines to reach the choir fire. Their light will expose the Warden.','The Warden carried a letter in Jalaal’s hand. “Let the forest hear the second note.”'],
['The Whispering Forest','Thorn Regent',9,'Linn • orchard keeper','The roots repeat what they hear. Wake the three singing trees. Listen for the voice that taught them to march.','Beneath the last root lies a map of the old aqueduct. The prince has marked every village well.'],
['The Forgotten Ruins','Ancient Guardian',8,'Veya • archivist','The wells lead to the first bell. Read the three tablets in their carved order. The middle stair comes first, then west, then east.','The tablets name a crown that binds eight bells to a single will. The fourth hangs above the clouds.'],
['The Skybound Kingdom','Storm Warden',10,'Pell • sky courier','I delivered the prince’s orders. I thought we were evacuating people. His guards took the bells instead. Raise the three sky flags to call my ship.','Pell flies you north. Far below, every bell on the ice is ringing without a hand to move it.'],
['The Frozen Expanse','Frost Demon',11,'Eira • ice keeper','A traveller named Arron followed your tracks. He says the dark follows your pulse. Set three lamps along the glacier so he can find you.','The ice breaks. In its reflection Jalaal is alone, trying to pry a crown from his head. A shadow holds his wrists.'],
['The Shadow Realm','Shadow Lord',8,'Veya • archivist','I crossed through the mirror after you. Each shadow holds a memory Jalaal buried. Open the mirrors and let him remember.','In the glass you see Jalaal send the first monsters to the west gate. The crown was still on the table.'],
['The Abyss of Betrayal','Abyssal Beast',4,'Soren • Royal Scout','I kept the orders. He wanted the council frightened enough to give him absolute power. Take the three seals. They carry his confession.','A voice behind the gate whispers the little song you taught him. The final note is missing.'],
['The Last Battle','Jalaal • Dark King',2,'Arron','The crown answers to every bell at once. Silence the three echoes here. I’ll hold the bridge for the villagers. The last choice is yours.','The last bell falls silent.']
]
const things=['signal fires','singing trees','tablets','sky flags','lamps','mirrors','seals','echoes']
const art={}
for(let [k,n] of Object.entries({dawn:1,aura:96,relic:10,guard:30,gem:24,duel:9,t:1,n:12,b:8,h:6,bg:26,j:8,w:8}))for(let i=0;i<n;i++){
 let im=new Image();im.src='asset/royal/'+k+i+'.png';art[k+i]=im
}
const P=player,C=ctx,G=342,$=id=>document.getElementById(id),dist=Math.abs
function fresh(){return {node:-3,t:0,rank:1,xp:0,skill:[0,0,0],flags:{},seen:[],log:[],mp:100,c:0,gold:0,orbs:0,potions:0,boughtHeal:false,ap:[0,0,0,0,0],mana:0,levels:[0,0,0,0],owned:[[0],[0]],equip:[0,0],dark:false,finished:false,keys:[],quests:{},dead:[],check:125,arron:false,won:false,opened:[],found:[]}}
function gear(){return {speed:s.equip[0]*.012}}
function stats(){
 let [a,b,d]=s.levels,[w,r]=s.equip
 combat.damage=25+s.skill[0]*4+8*a+dmg13[w]
 magic.damage=58+s.skill[1]*7+12*b+(s.dark?42:0)+(w>=3?10:0)
 progression.armourLevel=d
 P.maxHealth=100+s.skill[2]*10+20*d
 P.health=Math.min(P.health,P.maxHealth)
}
function toast(t){notice=t;timer=2.6}
function tone(f,t=.2,v=fx,type='sine'){
 if(!sound||!v)return
 let a=sound.createOscillator(),g=sound.createGain(),z=sound.currentTime
 a.frequency.value=f;a.type=type;a.connect(g);g.connect(sound.destination)
 g.gain.setValueAtTime(.0001,z);g.gain.exponentialRampToValueAtTime(.12*v,z+.018);g.gain.exponentialRampToValueAtTime(.0001,z+t);a.start();a.stop(z+t+.01)
}
function score(){
 if(!sound||sound.currentTime<nextBeat)return
 let f=[147,165,110,196,131,123,98,110][s?.c||0],p=boss?[0,7,3,12,0,6,3,10]:[0,7,12,15,14,7,10,3,0,7,12,19,17,15,10,7]
 tone(f*2**(p[beat%p.length]/12),1.4,music,'triangle')
 if(beat%4===0)tone(f/2,2.6,music)
 beat++;nextBeat=sound.currentTime+(boss?.28:.54)
}
function clearKeys(){sprint='';input.left=input.right=false;activeTouches.clear()}
const panel=$('panel'),ui=$('ui')
function closeUI(){stopSpeech();screenUI=null;panel.hidden=true;scene=null;clearKeys();ui.hidden=false}
function menu(title,body,list,pic='',tag='HISTORIA  /  THE BATTLE OF LOVE',back=null){panel.dataset.screen='dialogue';
 screenUI=null;stopSpeech();clearKeys();ui.hidden=true;panel.hidden=false;panel.className=scene!==null?'story':''
 panel.innerHTML='<article>'+(pic?'<img src="'+art[pic].src+'">':'')+'<section><small>'+tag+'</small><h1>'+title+'</h1><div>'+body+'</div><footer></footer></section></article>'
 if(back)list.push(['Back',back])
 if(!pic)panel.className='seal'
 let emblem=tag==='TRADE'?'shop':title==='Magic'?'k':title==='Wayshrine'?'portal':title.startsWith('Replace')?'save':title.includes('restored')?'cup':title==='Credits'?'person':'star'
 panel.querySelector('small').innerHTML='<svg viewBox="0 0 48 48"><path fill="currentColor" fill-rule="evenodd" d="'+paths9[emblem]+'"/></svg>'
 if(title.includes('restored')&&s.c%2===0&&document.body){
 let badge=document.createElement('img');badge.className='prize12';badge.src=art['gem'+s.c*3].src;badge.alt=names12[s.c/2]+' charm'
 panel.querySelector('article').prepend(badge)
 }
 list.forEach(([name,fn],i)=>{let b=document.createElement('button');glyphButton(b,name,i);b.onclick=()=>{cue('tap');fn()};panel.querySelector('footer').append(b)})
 panel.querySelector('section').scrollTop=0
 if(pic?.startsWith('n')&&!body.includes('<')&&!['TRAINING','TRADE','SATCHEL','ROYAL ARCHIVES','FALLEN'].includes(tag)){
 let page=panel.querySelector('section div')
 panel.className='speech';writeLine(page,body,title)
 if(document.body){
 let b=document.createElement('button');b.className='speech12'
 function sync(){b.setAttribute('aria-label','Spoken dialogue '+(narrator?'on':'off'));b.innerHTML='<svg viewBox="0 0 48 48"><path fill="currentColor" d="'+paths9.fx+'"/></svg>';b.style.color=narrator?'#94f4d7':'#ab9fa4';b.style.textDecoration='none';b.style.opacity=narrator?'1':'.6'}
 b.onclick=()=>{narrator=!narrator;prefs();sync();if(narrator)writeLine(page,body,title);else{stopVoiceOnly();if(writer)writer.voice=false}}
 sync();panel.append(b)
 }
 page.onclick=()=>{if(!reveal()&&list.length===1)panel.querySelector('button')?.click()}
 }
}
function pages(bg,lines,done){
 let i=0
 function next(){
 if(i===lines.length){save();closeUI();done();return}
 scene=bg
 let [name,id,msg]=lines[i++]
 menu(name,msg,[[i===lines.length?'Continue':'Next  ›',next]],'n'+id,'CHRONICLE   /   '+i+' of '+lines.length)
 }next()
}
function credits(back){menu('Credits','A game by Gyanesh Pathak<br>HISTORIA • The Battle of Love<br>Original project sprites, AI-assisted illustration and programming. Music performed live with Web Audio.',[], 'n0','ROYAL ARCHIVES',back)}
const items=[['Heirloom','Stone sword','Iron sword','Steel sword','Diamond sword'],['Court silk','Stone armour','Iron armour','Steel armour','Diamond armour']]
function grant(k,i){if(!s.owned[k].includes(i)){s.owned[k].push(i);toast('New gear • '+items[k][i])}}

function drink(m=false){if(m&&s.mana&&s.mp<100){s.mana--;magic.cooldown=0;s.mp=100}
 else if(!m&&s.potions&&P.health<P.maxHealth){s.potions--;P.health=Math.min(P.maxHealth,P.health+45)}
 else return toast(m?(s.mana?'Mana full':'No tonic'):(s.potions?'Health full':'No potion'))
 cue('heal');toast(m?'Mana restored':'Health restored');save()}
function bag(msg=''){gearPage(msg)}
function bossAI(e,dt){
 if(!e.alive)return
 if(e.stun>0){e.stun-=dt;return}
 let dx=P.x-e.x-40,phase=e.health<e.maxHealth*.5
 e.facing=Math.sign(dx)||1;e.flash=Math.max(0,e.flash-dt);e.clock-=dt
 if(e.clock>.65&&dist(dx)>64)e.x+=e.facing*(phase?95:65)*dt
 if(s.c===7&&e.clock<.24&&e.clock+dt>=.24&&dist(dx)<108&&P.y>G-144)takeDamage(Math.floor(e.damage*.48))
 if(e.clock>0)return
 cue('bossAtk');let mode=s.c===7?[2,5,0,3,6,1,4][e.cycle%7]:s.c
 if(!s.c){
 let x=P.x+17
 if(phase&&e.cycle%2){for(let dx of [-175,0,175])haz.push({x:x+dx,t:.93,w:47,h:345})}
 else for(let i=-4;i<=4;i++)haz.push({x:x+i*120,t:.74+Math.abs(i)*.12,w:61,h:43})
 e.clock=phase?2.1:2.65;e.cycle++;tone(82,.65);return
 }
 let offsets=[[0],[-110,110],[-180,0,180],[0],[-125,0,125],[0,-60,60],[-200,0,200]][mode]
 for(let v of offsets)haz.push({x:P.x+17+v,t:mode===3?.62:.96,w:[138,57,52,49,72,42,96][mode],h:[45,115,350,350,70,64,90][mode]})
 if(phase&&mode!==0&&mode!==2&&mode!==3)haz.push({x:e.x+56,t:.96,w:85,h:42})
 e.clock=(phase?1.65:2.25)-s.c*.045;e.cycle++;tone(83,.55)
}
function ending(){pages(8,[['The last bell',0,'I caught him as the crown broke. His hand searched my pocket for the little brass bell. I rang it twice.'],
 ['Jalaal',1,'I remember the peaches. You knew I’d saved one for you. Thank you for freeing me, Historia. I will always love you.'],
 ['Historia',0,'He died before the second note faded. I carried him home across the aqueduct. In the spring we gave every village its bell back.'],
 ['Years later',2,'You still climb the garden wall, even now that the palace is yours.'],
 ['Historia',0,'Arron and I made a home beside the orchard. On our wedding morning we climbed that wall together. Below us, eight villages rang out, each in its own time.']],()=>{scene=8;credits(title)})}
function sprite(id,x,y,h,flip=false){
 let a=art[id];if(!a?.naturalWidth)return
 let w=h*a.naturalWidth/a.naturalHeight
 C.save();C.translate(x,y);if(flip)C.scale(-1,1);C.drawImage(a,-w/2,-h,w,h);C.restore()
}
function rect(x,y,w,h,col){C.fillStyle=col;C.fillRect(x,y,w,h)}
function label(str,x,y,col='#fff2c9',size=14){
 C.save();C.font='bold '+size+'px Georgia';C.textAlign='center';let w=C.measureText(str).width+22
 rect(x-w/2,y-size-4,w,size+11,'#100e20dd');C.fillStyle=col;C.fillText(str,x,y);C.restore()
}
function jewel(x,y,r,col){
 C.save();C.translate(x,y);C.rotate(Math.PI/4);C.shadowBlur=14;C.shadowColor=col;rect(-r,-r,r*2,r*2,col);rect(-r*.55,-r*.55,r*1.1,r*1.1,'#fff5db');C.restore()
}
function resize(){
 H=450;W=Math.max(790,Math.round(H*innerWidth/innerHeight));dpr=Math.min(devicePixelRatio,2,1800/W)
 canvas.width=W*dpr;canvas.height=H*dpr;C.setTransform(dpr,0,0,dpr,0,0)
}
const cast=[
 [4,'The Royal Kingdom','In the palace garden, a familiar whistle rose above the sound of the fountain.'],
 [5,'Prince Jalaal','You’re late. I’ve had to eat both peaches.'],
 [5,'Historia','You saved one. There’s juice running down your sleeve.'],
 [6,'Jalaal','And I brought this. One ring if you need me. Two if you miss me.'],
 [4,'Historia','What about three?'],
 [4,'Jalaal','Three if your father catches us.'],
 [5,'Historia','Then I’d better ring twice while I can.'],
 [7,'Jalaal','The west farms burned for three nights while the council argued. If I held all eight bells, I could send help in a heartbeat.'],
 [6,'Historia','Or call every guard away at once. Those bells belong to the people who live there.'],
 [4,'The west bell','Three strokes. Then a fourth, from somewhere beneath the river.'],
 [5,'Jalaal','That’s the Warden’s alarm. I’ll take the lower road. Meet me at the crossing!'],
 [6,'Soren • Royal Scout','The gates are falling! Iven knows the old signals. Take your sword from the armoury. Find him in Greenwood!'],
 [4,'Historia','Get the families out, Soren. I’ll clear the road.']
]
const ease=x=>Math.max(0,Math.min(1,x))
function intro(){
 screenUI=null;stopSpeech();P.x=125;scene=null;clearKeys();ui.hidden=true;panel.hidden=false;panel.className='cinema'
 panel.innerHTML='<button id="skip">Skip intro ›</button><div id="line"></div><button id="advance">Next ›</button>'
 glyphButton($('skip'),'Skip',0);glyphButton($('advance'),'Continue',0);film={i:0,t:0};$('skip').onclick=endFilm;$('advance').onclick=advance;$('line').onclick=advance;caption()
}
function caption(){let [,n,t]=cast[film.i];$('line').innerHTML='<small>'+n+'</small><p id="words9"></p>';writeLine($('words9'),t,n)}
function nextLine(){if(!film)return;if(++film.i===cast.length)return endFilm();film.t=0;caption()}
function endFilm(){film=null;panel.innerHTML='';s.flags.garden=true;closeUI();visit(-1)}
function cinematic(dt){
 let f=film,i=f.i
 f.t+=dt
 f.t=Math.min(f.t,cast[i][0]*.999)
 let t=f.t/cast[i][0],v=i+t
 for(let at of [6.12,6.35,9.08,9.27,9.46,9.79])if(v>=at&&(f.last||0)<at)tone(at<7?784:147,1.5,fx)
 f.last=v
 let zoom=1+.28*ease(v/2)-.28*ease((v-11)/2),y=H*.69
 C.save();C.translate(W/2,H/2);C.scale(zoom,zoom);C.translate(-W/2,-H/2)
 rect(0,0,W,H,'#100d20')
 for(let k of [0,12]){let a=art['bg'+k];if(!a.naturalWidth)continue;C.globalAlpha=k?ease(v*2-1):1;C.drawImage(a,-W*.06-ease(v/10)*W*.09,-H*.24,W*1.21,H*1.31)}
 C.globalAlpha=1
 if(v>9)rect(0,0,W,H,'rgba(87,12,26,'+(.17+.09*Math.sin(v*18))+')')
 stone(0,y,W,165)
 for(let j=0;j<34;j++){C.fillStyle=j%2?'#ffbdad':'#fff2c6';C.beginPath();C.ellipse((j*157+focus*15)%W,(j*61+focus*8)%y,4,1.7,j+v,0,7);C.fill()}
 let hx=W*(.08+.32*ease(v/1.2)-.05*ease(v-11)),jx=W*(1.08-.49*ease((v-.45)/1.45)+.6*ease(v-10))
 let moving=t<.998&&(v<1.2||v>11&&v<12),img=getFrame(moving?'run':'idle',Math.floor(focus*(moving?11:4))%(moving?8:4))
 if(img)C.drawImage(img,hx-87,y-183,174,195)
 if(v<11)sprite(t<.998&&(v<1.9||v>10)?'j'+(Math.floor(focus*10)%8):'j0',jx,y,151,v>10)
 if(v>10.55)sprite('n4',W*(1.08-.48*ease(v-10.55)),y,145)
 if(v>3&&v<9)jewel(W*.5,y-64+Math.sin(v*10)*3,7,'#f8ba4c')
 C.restore()
}
function puzzle(title,desc,labels,answer,done){
 let heard=[]
 function pad(note=''){
 menu(title,desc+'<p>'+ (note||heard.map(i=>labels[i]).join('  •  ')||'Choose the first symbol')+'</p>',labels.map((v,i)=>[v,()=>{
 tone([294,392,494][i],.48)
 if(i!==answer[heard.length]){heard=[];pad('The lock resets. Read the clues again.');return}
 heard.push(i);if(heard.length===answer.length)done();else pad()
 }]),'','THE BELLMAKERS   /   '+heard.length+' of '+answer.length,closeUI)
 }pad()
}

let s,progression,room,boss,shield=0,cool=0,haz=[],objects=[],effects=[],lootDrops=[],notice='',timer=0,scene=null,sound,music=.27,fx=.52,beat=0,nextBeat=0,down=0
let film=null,bg=0,slot=0,ride=null,cy=0,black=0,focus=0,spikes=[],barrier=null,box=null,plate=0,weather=0,cut=0
const regions=[
['West gate|Greenwood|Eastern woods|Rook river|Riverside|Copper mines|Buried choir|Warden’s fortress|Hall of chains|The missing patrol|Flood bells',[13,1,2,14,1,15,3,24,24,2,14],'West fire|River beacon|Choir fire','The crest on this bell belonged to Jalaal’s mother. How did it get here?','The ferryman lowers his voice. “Your prince paid me to keep the bridge shut.”','Soren','Patrol badges','Moonleaf'],
['Briar pass|Orchard cottages|Mimic grove|Hollow roots|Fernwatch|Sunken boughs|Chapel oak|Root prison|Heartwood|Foxglove path|The silent nest',[2,1,2,15,2,3,2,24,2,14,3],'Humming elm|Weeping ash|Chapel oak','A tree calls my name in Jalaal’s voice. It knows the song we sang in the garden.','Linn found boot prints under the roots. An army passed this way beneath the river.','Pell','Seed pods','Night bloom'],
['Old aqueduct|Wellkeepers’ rest|Fallen stair|Sealed cistern|The scriptorium|Hall of dust|Glass library|Forgotten dungeon|Court of stone|Dry well|Stolen pages',[14,4,3,24,19,15,3,24,3,15,19],'Water tablet|Oath tablet|Crown tablet','I find a portrait of the first bell keeper. Someone has scratched the crown out of the painting.','The bearer commands the crown once. After that, the crown commands its bearer.','Veya','Clay seals','Silver ink'],
['Wind stair|Cloud harbour|Kite ridge|Suspended gardens|East mooring|Storm engine|Signal spire|Lightning keep|Thunderhead|Lost airship|Wind vault',[4,4,4,12,4,23,10,22,10,4,19],'Pilot flag|Signal flag|Storm flag','From up here I can see wagons taking the village bells north.','Pell slipped a key to a silver-haired prisoner. The man freed six families before he fled.','Pilot Tavi','Sail pins','Storm silk'],
['Snowline|Whitepine|Wolf track|Glacial rift|Icebound hospice|Blue ice cave|Winter tower|Frost palace|The long night|Lost caravan|Frozen well',[5,5,5,3,5,15,5,22,5,5,3],'Dawn lamp|Watch lamp|Midnight lamp','An old lamp burns with a flame that casts no heat. The shadow reaches for me.','Arron’s footprints are filling with snow. Beneath them a second trail shines like ink.','Eira','Fur clasps','Ice lilies'],
['Mirror lake|Dusk refuge|Hall of doubles|Sunless quay|The last lantern|Memory cells|Shattered spire|House of grief|Black mirror|Unwritten names|Blind passage',[6,8,6,3,8,24,19,24,6,3,6],'Mirror of fear|Mirror of pride|Mirror of grief','Jalaal stands beside the burning farms. He has carried a child out of the smoke.','In the glass he gives the order. “Scare the council. Make them ask me to rule.” The crown still lies on the table.','The archivist','Glass eyes','Ash roses'],
['Cinder trail|Ember camp|Furnace road|The broken span|Ash harbour|The royal foundry|Watchtower|Iron bastion|The abyss|The last patrol|Cold forge',[7,13,7,7,13,16,24,23,7,15,24],'Royal warrant|Marching seal|Final order','The prince ordered the gates locked. He wanted absolute power long before the crown touched him.','Soren kept the original. His sister stitched it inside her coat before they fled.','Soren','Guard insignia','Fire opal'],
['Last crossing|The outer court|Garden of ash|Fallen bridge|The sanctuary|Crown vault|Belfry|Throne approach|Hall of eight bells|The old nursery|Secret stair',[8,13,12,6,10,24,19,22,11,21,24],'First echo|Second echo|Last echo','A brass bell lies among the roses. I close my hand around it.','I ring twice. From the other side of the gate, someone taps twice in reply.','The chamberlain','Bell tongues','White roses']
]
const tasks=['Follow the woodland carvings, cross the river and drain the mines to reach the choir.','The trees have learned to speak. Find the three voices before the roots reach our wells.','Read the three tablets along the aqueduct. The old prison keeps the last one.','Raise three flags to guide my ship through the storm. The guards have stolen the bells.','Light the three lamps beyond Whitepine. The dark follows your pulse. A traveller named Arron is close.','Open the three mirrors. Every memory the prince buried made his shadow stronger.','Recover the royal orders. If the prince chose this, the kingdom deserves to know.','Silence the three echoes. I will keep the bridge open for the families. The rest is yours.']
const rooms={ '-4':['Royal chamber',21],'-3':['Gallery of kings',22],'-2':['Rose garden',12],'-1':['Royal armoury',23],11:['At home',9],12:['Forge',16],13:['Apothecary',17],14:['Scout lodge',18],15:['Brazier pass',5]}
const F=()=>s.flags,R=()=>regions[s.c],targets=()=>R()[2].split('|')
function place(n){if(n===16)return trials[s.c][0];return n===11?chapters[s.c][3]:rooms[n]?.[0]||R()[0].split('|')[n]}
function seen(n){return s.seen.includes(n)}
function note(t){if(!s.log.includes(t))s.log.push(t)}
function done(t){closeUI();toast(t);tone(540,.36);save()}
function say(n,t,id=0,cb=closeUI){menu(n,t,[['Continue',cb]],'n'+id,place(s.node))}
function obj(x,name,run,h=0,pic='',type='item'){objects.push({x,name,run,h,pic,type})}
let crossing=null,arrival=null,feet=0
function door(x,to,test=()=>true,h=0,pic=''){
 let o={x,to,house:pic.startsWith('h'),name:place(to),h,pic,type:'door',test,armed:true,open:0}
 o.run=()=>{
 if(crossing||P.dead||boss)return
 let ok=test()
 if(ok!==true){if(ok)toast(ok);cue('shut');o.armed=false;return}
 clearKeys();crossing={o,t:0,start:P.x};P.invincible=1;P.vx=0;cue('hinge')
 }
 objects.push(o)
}
function portals(dt){
 if(boss||P.dead)return
 for(let o of objects){
 if(o.type!=='door')continue
 let dx=dist(P.x+17-o.x),dy=dist(P.y+58-G+o.h)
 if(dx>68)o.armed=true
 let a=dx<128&&dy<60&&o.test()===true
 o.open=clamp(o.open+dt*(a?5:-3),0,1)
 if(!o.house&&P.grounded&&dx<=29&&dy<5&&o.armed){o.run();if(crossing)return}
 }
}
function walkThrough(dt){
 let v=crossing
 v.t+=dt
 v.o.open=clamp(v.o.open+dt*6,0,1)
 P.x=v.start+(v.o.x-17-v.start)*ease(v.t/.23)
 if(v.t>=.36){let n=v.o.to,old=s.node;crossing=null;visit(n,false,old)}
}
function arrive(old){
 let o=objects.find(d=>d.to===old)
 if(o){
 let left=o.x<160,right=o.x>world.width-230
 P.x=o.x-17+(left?76:right?-76:0)
 P.y=G-58-o.h;P.facing=right?-1:1
 s.check=P.x;cameraX=clamp(P.x-W*.4,0,world.width-W)
 cy=Math.min(0,P.y-188);o.open=1;o.armed=false
 arrival={x:o.x-17,y:G-o.h-58,t:.33}
 }
 for(let d of objects)if(d.type==='door'&&dist(d.x-P.x-17)<50)d.armed=false
}
function doorView(o){
 let {x,h,to,pic,open}=o,y=G-h,m=pic?.startsWith('h')
 if(m){shadow(x,y,110);sprite(pic,x,y,247)}
 C.save();C.translate(x,y);if(m)C.scale(.73,.73)
 let dx=clamp((x-cameraX-W/2)*.035,-12,12)
 function vaultShape(r){
 C.beginPath();C.moveTo(-r,0);C.lineTo(-r,-92);C.arc(0,-92,r,Math.PI,Math.PI*2);C.lineTo(r,0);C.closePath()
 }
 C.save();vaultShape(46);C.clip()
 rect(-48,-147,96,148,'#0b0a1b')
 let id=rooms[to]?.[1]??R()[1][to]??3,a=art['bg'+id]
 if(a?.naturalWidth)C.drawImage(a,dx-115,-129,230,129)
 rect(-48,-148,96,150,'#0c0b2452')
 for(let j=0;j<5;j++)rect(-45,-1-j*4,90,2,'#fff4cc80')
 for(let sign of [-1,1]){
 C.save();C.scale(sign,1)
 poly([[46,0],[29+dx*sign,-13],[29+dx*sign,-120],[46,-138]],'#140f23aa')
 C.translate(46,0);C.scale(1-open*.86,1)
 for(let j=1;j<=5;j++){rect(-j*9.5,-148,9.5,149,'#221422');rect(1-j*9.5,-148,8,149,blend(-140,140,'#43273a','#87513a','#352033'))}
 for(let yy of [-104,-30]){
 rect(-46,yy,46,8,'#262236');rect(-46,yy,46,2,'#bd9070')
 for(let k=0;k<4;k++)circle(-7-k*11,yy+4,1.6,gold)
 }
 circle(-36,-64,5,gold);C.restore()
 }
 C.restore()
 for(let i=0;i<13;i++){
 C.save();C.translate(0,-92);C.rotate((i+.5)*Math.PI/13)
 let a=i===6
 poly([[-44,-5],[-64,-7],[-64,7],[-44,5]],a?'#daab59':'#665774')
 poly([[-45,-4],[-61,-6],[-61,5],[-45,4]],a?'#ffd88d':blend(-6,12,'#ac9992','#74657b','#372f4d'))
 C.restore()
 }
 for(let sign of [-1,1])for(let j=0;j<5;j++){
 let bx=sign<0?-65:45
 rect(bx,-92+j*18.5,20,18,blend(-92+j*18.5,18,'#c1a898','#695774','#37324c'))
 rect(bx+(sign<0?15:0),-92+j*18.5,5,18,'#291c38aa')
 }
 rect(-68,-5,136,9,'#817480');rect(-68,-5,136,2,gold)
 jewel(0,-146,7,open>.4?'#6effea':gold)
 if(open>0)lightAt(0,-52,80*open,'#ffab47')
 C.restore()
 if(dist(P.x-x)<360)sceneLabel(o.name,x,y-(m?258:171),'#ffe9bf',17)
}
function actorDepth(){
 C.save()
 let u=crossing?ease(crossing.t/.36):arrival?arrival.t/.33:0
 if(u>0){
 let x=P.x+17,y=P.y+58,scale=1-.26*u
 C.translate(x+(arrival?(arrival.x-P.x)*u:0),y-10*u)
 C.scale(scale,scale);C.translate(-x,-y);C.globalAlpha=1-u*.94
 }
}


function ledge(x,h,w=150,lift=0){let p={x:x-w/2,y:G-h,w,h:25,base:G-h,lift};platforms.push(p);return p}
function guard(x,id,type='imp',elite=false){
 let key=s.node+'/'+id;if(s.dead.includes(key))return
 let e=type==='imp'?spawnImp(x):spawnEnemy(type,x);e.key=key;e.anchor=x;e.elite=elite;e.damage+=s.c*2
 e.health=e.maxHealth=Math.round((type==='brute'?290:e.health)*(1+.21*s.c)*(elite?1.35:1));e.archer=type==='imp'&&s.c>1&&id%3===0
}
function reward(e){
 if(e.rewardGranted)return;e.rewardGranted=true;cue(e.isBoss?'victory':'fallen',1,e.type==='brute'?.68:1)
 if(e.isBoss){s.won=true;ach[s.c]=true;prefs();s.gold+=40+5*s.c;s.orbs+=3;haz=[];save();if(s.c===7){fallen12=gameTime;return}return victory()}
 if(!e.key)return
 s.dead.push(e.key)
 
 s.xp+=e.elite?45:e.type==='brute'?28:12
 if(s.xp>=100+s.rank*18){s.xp-=100+s.rank*18;s.rank++;cue('rank');s.points=(s.points||0)+1;toast('Level '+s.rank+' • spend a point in Skills')}
 let roll=Math.random(),rare=e.type==='brute'
 if(roll<(rare?.66:.44))award13(e.x+e.width/2,e.y+e.height-12,(rare?5:2)+Math.floor(s.c/3))
 else if(roll<(rare?.89:.66))s.orbs++
 effects.push({x:e.x+22,y:G-42,life:.45});save()
}
function visit(n,load=false,from=null){
 let prev=s.node,back=prev>n&&prev<=8,home=({11:660,12:1870,13:1170,14:1250,9:1260,10:1490,15:2460})[prev]
 init12();if(!load&&from===null)cue(n===8?'portal':'gate');s.node=n;closeUI();reset()
 if(!seen(n))s.seen.push(n)
 bg=n===16?[24,2,3,4,5,6,7,11][s.c]:rooms[n]?.[1]??R()[1][n]
 world.width=({ '-4':1150,'-3':1780,'-2':1450,'-1':1550,0:2180,1:2660,4:2200,8:1150,9:3940,10:4070,15:3300,16:3280})[n]||(n>=11?1100:4400+((n*3+s.c)%5)*340)
 let end=world.width-145
 let x=load?s.check:from===null&&[11,12,13].includes(n)?254:prev===16&&n===7?end-110:home&&((prev===9&&n===2)||(prev===10&&n===5)||(prev>=11&&prev<=14&&(n===1||n===4))||(prev===15&&n===5))?home:back?end-115:175
 s.check=x;Object.assign(P,{x,y:G-58,vy:0,vx:0,facing:back?-1:1,grounded:true,jumps:0,dead:false,damageTimer:0,invincible:1.1})
 stats();if(load||n===1||n===4||n===8||n===15)P.health=P.maxHealth
 cameraX=clamp(x-W*.4,0,world.width-W);cy=0;black=.45;toast(place(n))
 if(n<0)palace(n,end)
 else if(n===0){
 if(!s.c)door(95,-1)
 guard(790,1);guard(1450,2,s.c?'flyer':'imp');ledge(1070,93)
 door(end,1,()=>enemies.some(e=>e.alive)?'Clear the road first':true)
 }else if(n===1||n===4){
 door(95,n-1)
 if(n===1){door(660,11,undefined,0,'h1');door(1870,12,undefined,0,'h2')}
 else {door(1170,13,undefined,0,'h3');obj(600,'Traveller',()=>say('The road ahead',R()[4],10),0,'n10')}
 obj(end-370,'Wayshrine',rest,0,'','portal')
 door(end,n+1,()=>s.quests.main?true:'Visit '+place(11)+' first')
 }else if(n>=11&&n<=14){
 let j=['main','forge','brew','scout'][n-11],id=[chapters[s.c][2],6,7,4][n-11]
 room={job:j,id,n:place(n)}
 door(95,n===13?4:1);door(world.width-98,n===13?4:1);obj(610,n===11?place(n):n===12?'Tomas':n===13?'Mara':R()[5],talk,0,'n'+id)
 }else if(n===8){door(90,7);obj(480,'Challenge',duel,0,'','portal')}
 else if(n===15){
 obj(155,'Historia',revive,0,'n0');for(let j=0;j<4;j++){guard(650+j*535,j,j===1?'brute':'imp');ledge(880+j*530,98)}
 if(!s.spark)obj(2990,'Brazier',()=>{s.spark=true;objects.pop();done('Return to Historia ←')},0,'','fire')
 }else if(n===16)vault()
 else if(n===9||n===10)detour(n,end)
 else field(n,end)
 arrive(from);save()
}
function reset(){crossing=arrival=null;trial12=null;lift12=null;
 room=boss=ride=box=barrier=null;objects=[];haz=[];spikes=[];lootDrops=[];effects=[];enemies.length=platforms.length=magic.projectiles.length=0;shield=cool=down=weather=0
 combat.cooldown=combat.attackDuration=magic.cooldown=0;combat.attacking=false;world.ground=G
}
function palace(n,end){
 if(n>-4)door(85,n-1)
 if(n===-4){
 obj(535,'Mira',()=>{F().awake=true;save();say('Mira','Your Highness, the council is waiting. And Prince Jalaal is whistling outside the rose garden again. I told him you’d take the gallery.',9)},0,'n9')
 door(end,-3,()=>F().awake||'Speak to Mira')
 }else if(n===-3){
 obj(420,'Soren',()=>say('Soren','The west patrol missed its signal. I sent a runner. The prince is out on the upper terrace. Jump again in the air to reach it.',4),0,'n4')
 ledge(864,85,230);ledge(1080,161,210);ledge(1310,249,240);ledge(end,250,365)
 door(end,-2,undefined,250)
 }else if(n===-2){
 if(!F().garden)obj(855,'Jalaal',intro,0,'n1')
 door(end,-1,()=>F().garden||'Meet Jalaal first')
 }else {
 obj(490,'Quartermaster',()=>{F().armed=true;save();say('Tomas','Take your mother’s blade. Face the training shade and strike. Guard against its counterattack. The west gate is beyond it.',6)},0,'n6')
 if(F().armed)guard(980,0)
 else {let q=objects.at(-1),run=q.run;q.run=()=>{if(!F().armed)guard(980,0);run()}}
 door(end,0,()=>!F().armed?'Talk to the quartermaster':enemies.some(e=>e.alive)?'Defeat the training shade':true)
 }
}
function rest(){cue('portal');P.health=P.maxHealth;s.mp=100;save();menu('Wayshrine','Health and mana restored.',[['Travel',atlas]],'','SANCTUARY',closeUI)}
function talk(){
 let j=room.job,id=room.id,n=room.n
 if(j==='main'){
 if(s.quests.main)return say(n,tasks[s.c],id)
 return menu(n,tasks[s.c],[['Accept quest',()=>{s.quests.main=1;note(tasks[s.c]);done('Journey east →')}],['Not now',closeUI]],'n'+id,'CHAPTER '+(s.c+1))
 }
 if(j==='brew')return store12(j)
 if(j==='scout')return questView(9,true)
 if(j==='forge')return store12(j)
}
const riddles=[
['Sun Oak Moon','Dawn lights the branches before night falls.','012'],
['Seed Leaf Fruit','Harvest ends the song. Begin underground.','012'],
['Crown Well Hand','Draw from the well. Lift your hand to take the crown.','120'],
['Wind Sail Star','Read the star, then catch the wind in your sail.','201'],
['Ice Water Cloud','The cloud rains, the lake freezes.','210'],
['Prince Crown Shadow','The prince put on the crown. His shadow became king. Read it backwards.','210'],
['Fire Smoke Ash','The first warning was smoke. Then we saw the fire. Only ash remained.','102'],
['Once Twice Thrice','Miss me. Need me. Miss me. Your father catches us.','1012']]

function lock(n,cb){
 let [names,clue,order]=riddles[s.c],a=names.split(' '),idx=[1,2,0]
 puzzle(place(n),clue,idx.map(k=>a[k]),[...order].map(k=>idx.indexOf(+k)),cb)
}
function light(i){
 if(s.keys.includes(i))return toast('Already restored')
 function receive(){
 s.keys.push(i);cue('bell');s.orbs++;save()
 if(i===1&&s.c===4&&!s.dark){s.arron=true;s.node=15;s.check=175;save();return pages(5,[['Historia',0,'The cold is under my skin. I can’t feel my hands…'],['Arron',2,'Her pulse is fading. Eira said to bring a spark from the eastern brazier. Hold on.']],()=>visit(15))}
 let t=i===2?'The way into '+place(7)+' is open.':R()[3+i];note(t);save();say(targets()[i],t)
 }
 if(i===2)lock(6,receive);else receive()
}
function revive(){
 if(!s.spark)return toast('Find the brazier to the east')
 s.dark=true;s.arron=false;s.node=5;s.check=175;save();pages(5,[['Historia',0,'Thank you, Arron. The cold has stopped.'],['Arron',2,'Look at your hands.'],['Dark Energy Blast',0,'The dark answers to me now. I can break the crown.']],()=>visit(5))
}
function treasure(x,h,tag){
 if(F()[tag])return
 obj(x,'Treasure',()=>{if(F()[tag])return;F()[tag]=true;award13(x,G-h-23,8+s.c);s.orbs++;objects=objects.filter(o=>o.x!==x);cue('treasure');done('Treasure • '+(8+s.c)+' gold and one orb')},h,'','chest')
}
function fork(){
 if(F().fork)return toast('Path • '+F().fork)
 let pair=[
 ['The ferryman','Repair the bridge with two bundles of timber or take the flooded stepping stones.','Bridge','Millrace'],
 ['The orchard','The nursery feeds the village. Spend one potion to save it, or cross the thorns.','Save trees','Thorns'],
 ['The well','Give the keeper a memory for a safe passage or brave the cistern.','Give 1 orb','Cistern'],
 ['The mooring','Fly under a pilot’s flag or leap between the sky rafts.','Pay 15 gold','Sky rafts'],
 ['The ice keeper','Lend a potion to the watch or cross the thin ice alone.','Help watch','Thin ice'],
 ['Your reflection','Will you face the truth or keep your strength for the fight?','Give 1 orb','Dark water'],
 ['The chain ferry','Free the ferryman from his debt or cross the furnace alone.','Pay 20 gold','Furnace'],
 ['The last bridge','Spend the last of your light on the royal guard or walk the broken bridge.','Give 2 orbs','Broken span']][s.c]
 let [key,cost]=[['wood',2],['potions',1],['orbs',1],['gold',15],['potions',1],['orbs',1],['gold',20],['orbs',2]][s.c]
 function choose(safe){
 if(safe&&(s[key]||0)<cost){closeUI();return toast(s.c?'Insufficient supplies • alternate route available':'Timber on both high ledges to the west')}
 if(safe)s[key]-=cost
 F().fork=pair[safe?2:3];F().safe=safe;barrier=null;if(safe)spikes=[]
 note(pair[0]+' • '+F().fork);done(F().fork)
 }
 menu(pair[0],pair[1],[[pair[2],()=>choose(true)],[pair[3],()=>choose(false)]],'n10','CHOOSE A PATH',closeUI)
}
function field(n,end){
 door(94,n-1)
 let c=s.c,k='lock'+n,i=({2:0,3:1,6:2})[n]
 const L=(x,h,w=145,m=0)=>ledge(x,h,w,m)
 let setup=(n+c)%4
 for(let j=0;j<3;j++)L(550+j*210,[86,164,90][j])
 treasure(760,164,'ch'+n)
 if(n===2||n===5){
 let k=n===2?9:10
 obj(n===2?390:632,giver(k),()=>questView(k,true),0,k===9?'n4':'n7','request')
 objects.at(-1).quest=k
 }
 if(n===2){ledge(1260,107,186);door(1260,9,()=>!!s.quests[9]||'Speak to '+giver(9)+' first',107)}
 if(n===5){ledge(1490,107,186);door(1490,10,()=>!!s.quests[10]||'Speak to '+giver(10)+' first',107)}
 if(n===3){
 if(!c)for(let j of [0,1])if(!F()['wood'+j])obj(550+j*420,'Timber',()=>{if(F()['wood'+j])return;F()['wood'+j]=true;s.wood=(s.wood||0)+1;done('Timber '+s.wood+'/2')},[86,90][j])
 obj(1500,'Choose route',fork,0,'n10')
 if(!F().fork)barrier={x:1700,msg:'Speak to the traveller'}
 if(!F().safe){
 spikes.push([1850,3250])
 for(let j=0;j<7;j++)L(1875+j*217,80+(j%3)*34,145,j%2?32:0)
 }
 }else{
 if(n===2||n===6){
 let hint=riddles[c][1]
 obj(1480,'Inscription',()=>{note(hint);save();say('Carved in stone',hint,8)})
 }
 if(n===5&&!c&&!F().magic)obj(1010,'Learn Blast',()=>{F().magic=true;done('Blast unlocked • cast at the cracked wall')},0,'','fire')
 if(n===5||n===7||n===2||n===6){
 let mode=n===5&&!c?2:(c+({2:0,5:1,6:2,7:3})[n])%4
 if(!F()[k]){
 let hints=['Push the crate onto the brass plate','Climb to the lever','Fire Blast into the blue wall','Defeat the marked sentry']
 if(!c&&n===2)mode=0
 barrier={x:3180,msg:hints[mode],mode,k}
 if(mode===0){box={x:2200};plate=2770}
 if(mode===1){
 for(let j=0;j<4;j++)L(1950+j*218,87+j*90,158,j===2?22:0)
 obj(2604,'Pull lever',release,357,'','lever')
 }
 if(mode===3)guard(2650,77,'brute',true)
 if(mode===2&&n===5&&!c)barrier.msg='Learn Blast at the blue flame, then cast here'
 }
 }
 if(!box&&barrier?.mode!==1){
 for(let j=0;j<5;j++)L(1820+j*222,[[100,166,230,160,78],[80,130,84,132,88],[80,172,260,350,266],[120,94,155,89,122]][setup][j],156,j===1||j===3?25:0)
 if(n===6||setup===1)spikes.push([1910,2570])
 }
 }
 for(let j=0;j<6;j++){
 let x=[n===2||n===5?2020:510,1100,1710,3420,end-490,end-940][j]
 if(j===2&&n===3||j===5&&end<4900)continue
 guard(x,j,['imp','flyer','imp','imp','brute','flyer'][(j+c+n)%6])
 }
 if(i!==undefined){
 let x=end-405
 for(let j=0;j<3;j++)L(x-436+218*j,85+j*90,165,j===1&&n!==2?28:0)
 obj(x,targets()[i],()=>light(i),265,'','fire')
 }
 if(n===5){
 obj(end-305,mechanism(),()=>{if(F().sluice)return toast('Open')
 let [desc,labels,sequence]=[
 ['Drain the shelf after the surface. Finish at the bottom.','Deep Surface Shelf','120'],
 ['The branches drink after the trunk. Begin below the earth.','Trunk Roots Branches','102'],
 ['The king entered second. The queen was the last.','Queen King Scribe','210'],
 ['The ship lifts when wind catches silk. The compass comes last.','Silk Wind Compass','102'],
 ['Trace the light from green through violet to the colour of ice.','Blue Green Violet','120'],
 ['She looked into the mirror and saw her shadow. Reverse that memory.','Mirror Princess Shadow','201'],
 ['The smith heats the iron, shapes it and cools it.','Hammer Water Fire','201'],
 ['The eight bells answer east, west, then east once more.','West East North','101']
 ][s.c]
 puzzle(mechanism(),desc,labels.split(' '),[...sequence].map(Number),()=>{F().sluice=true;done('The lower stair opens')})},0,'','lever')
 }
 if(n===7)obj(end-385,'Chained guard',judgement,0,'n4')
 end=crossing12(n,end)
 door(end,n===7&&c&&!F().trial?16:n+1,()=>trial12&&!trial12.done?'Solve the crossing':i!==undefined&&!s.keys.includes(i)?'Reach '+targets()[i]+' above':n===5&&!F().sluice?'Use '+mechanism():n===7&&!s.verdict?'Talk to the guard':true)
}
function release(){cue('gate');
 if(!barrier)return
 F()[barrier.k]=true;barrier=null;box=null;done('Gate unlocked')
}
function judgement(){
 if(s.verdict)return toast('Your choice • '+s.verdict)
 let decide=v=>{s.verdict=v;note(v==='mercy'?'The guard will weaken the guardian.':'The royal seal grants eight seconds of protection.');done('The gate opens')}
 menu('The guard','“I can break the guardian’s armour. If you leave me here, take my seal. It will protect you for eight seconds.”',[['Free the guard',()=>decide('mercy')],['Take the seal',()=>decide('seal')]],'n4','AT THE GATE',closeUI)
}
function detour(n,end){
 door(98,n===9?2:5)
 let tag='job'+n
 let clue='clue'+n
 if(!F()[clue]&&!F()[tag]){
 let at=620+((s.c+(n===9?0:2))%4)*780+436
 obj(at,errands()[n-9][1],()=>{F()[clue]=true;objects=objects.filter(o=>o.type!=='trace');note(errands()[n-9][2]);save();say(giver(n),errands()[n-9][2],n===9?4:7)},254,'','trace')
 }
 for(let j=0;j<4;j++){
 let x=620+j*780
 guard(x-110,j,j===2?'brute':j===1?'flyer':'imp')
 for(let p=0;p<3;p++)ledge(x+p*218,90+p*82,145,p===1?33:0)
 if(j%2===n%2)spikes.push([x+100,x+390])
 if(j===1)treasure(x,90,'ch'+n)
 }
 obj(end,'Recover',()=>{
 if(F()[tag])return toast('Recovered')
 if(!F()[clue])return toast('Find the teal shard on the high ledges')
 if(enemies.some(e=>e.alive))return toast('Clear the four sentries')
 let win=()=>{F()[tag]=true;done('Return to '+giver(n))};if(n===10)chooseCache(win);else win()
 },0,'','chest')
 door(end+70,n===9?2:5,()=>F()[tag]||'Recover the treasure first')
}
function duel(){
 function go(){
 closeUI();P.x=188;P.health=P.maxHealth;P.invincible=1;s.mp=100
 cue('roar');boss=spawnEnemy('brute',755)
 let hp=Math.round([1050,1390,1700,1950,2440,2950,3500,4200][s.c]*(s.verdict==='mercy'?.8:1))
 if(s.verdict==='seal')shield=8
 Object.assign(boss,{isBoss:true,health:hp,maxHealth:hp,width:112,height:112,y:G-112,damage:23+3*s.c,cycle:0,clock:1.8})
 }
 if(s.c===7)pages(11,[['Jalaal',3,'When I held all eight bells I made the council kneel. Then I tried to take off the crown. It made me kneel too.'],['Historia',0,'I saw your orders. You sent them to the gates before you ever wore it.'],['Jalaal',3,'I did. And I can still hear the people outside. When I lose my voice, ring twice. Please.']],go)
 else menu(chapters[s.c][1],['Jump the low waves. Slip between pillars when his armour cracks.','Stand between the thorns.','Move into the gaps between falling stones.','Keep moving to escape lightning.','Jump the ice ridges.','Step beyond the shadows.','Move between the burning lanes.'][s.c],[['Fight',go]],'b'+s.c,'BELL '+(s.c+1),closeUI)
}
function victory(){
 boss=null; if(s.c%2===0){s.gems[s.c/2]=true;save()}
 if(s.c===7){s.finished=true;save();return ending()}
 menu('Bell '+(s.c+1)+' restored',chapters[s.c][5],[['Travel onward',()=>{
 let a=fresh()
 for(let k of ['ap','boughtHeal','gems','socket','memory','nickname','spell','rank','xp','points','skill','equip','owned','gold','orbs','mana','dark','levels','t'])if(s[k]!=null)a[k]=s[k]
 a.potions=s.potions;a.c=s.c+1;s=progression=a;visit(0)
 }]],'n0',chapters[s.c][0])
}


// Local rules for the seven later citadels
const trials=[null,
 ['The root organ','The thickest root sounds first. Listen for the low note, then the highest and finally the one between.','Low|Middle|High',[0,2,1]],
 ['The flooded archive','Start with the centre well. Dry the west before the east.','West|Centre|East',[1,0,2]],
 ['Rig the skyship','Release the anchor on the lowest deck, hoist the sail above it and raise the flag at the masthead.','Anchor|Sail|Flag',[0,1,2]],
 ['The last thaw','Carry heat from the central hearth to the coldest lamp on the right. The western flame melts last.','West lamp|Hearth|East lamp',[1,2,0]],
 ['The prince’s memory','The three reflections show events in reverse. He gave the order, watched the gate fall, then took the crown. Restore the real sequence.','Crown|Gate|Order',[2,1,0]],
 ['Break the siege','Free the prisoners by defeating the three sentries. Open the wards in order from the west.','Outer ward|Inner ward|Vault',[0,1,2]],
 ['Two for love','Ring the middle bell twice, then the oldest one on the left. Leave the crown’s bell silent.','Old bell|Garden bell|Crown bell',[1,1,0]]]
function vault(){
 let [title,clue,names,order]=trials[s.c],a=names.split('|')
 let x0=870,dx=830
 obj(360,'Read',()=>{note(clue);save();say(title,clue,8)})
 let hit=i=>{
 if(F().trial)return toast('Door unlocked')
 if(s.c===6&&enemies.some(e=>e.alive&&e.key==='16/'+i))return toast('Defeat the sentry first')
 let ix=s.chime||0
 if(i!==order[ix]){s.chime=0;save();tone(92);return say(title,'The mechanism resets. '+clue,8)}
 tone([261,329,392][i],1);s.chime=ix+1
 if(s.chime===3){F().trial=true;s.orbs+=2;note(title+' • Complete');done('Door unlocked • two orbs')}else done(a[i]+' • '+s.chime+'/3')
 }
 for(let i=0;i<3;i++){
 let x=x0+dx*i,h=[0,90,160,90,162,90,0,84][s.c]
 if(s.c===3){x=1100+i*470;h=100+i*180;ledge(x-220,h-90,166,12)}
 if(h){ledge(x,h,180);if(s.c!==3)ledge(x-222,83,160)}
 obj(x,a[i],()=>hit(i),h,'','fire')
 if(s.c===6)guard(x-90,i,'brute',true)
 else if(s.c===4||s.c===5)guard(x-190,i,i===2?'flyer':'imp')
 }
 if(s.c===2||s.c===4)for(let x of [1110,1940]){spikes.push([x,x+260]);ledge(x+110,102,155,25)}
 door(95,7)
 door(3070,8,()=>F().trial||'Solve the trial first')
}


function mechanism(){return ['Sluice','Root lock','Royal procession','Airship helm','Aurora prism','Memory lock','Forge','Echo lock'][s.c]}

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
function goal(){
 let n=s.node
 if(room)return 'Walk through either arch to leave'
 if(boss)return chapters[s.c][1]
 if(n===16)return F().trial?'Open passage →':'Read the clue • '+(s.chime||0)+'/3'
 if(n===15)return s.spark?'← Return to Historia':'Find the brazier →'
 if(n===9||n===10)return F()['job'+n]?'Return to '+giver(n):!F()['clue'+n]?'Find the teal shard • upper ledges':enemies.some(e=>e.alive)?'Sentries  '+enemies.filter(e=>e.alive).length+' / 4':'Recover '+R()[n-3]+' →'
 if(n===-4)return F().awake?'Enter the gallery →':'Speak to Mira →'
 if(n===-3)return 'Double jump up the gallery →'
 if(n===-2)return F().garden?'Armoury →':'Meet Jalaal →'
 if(n===-1)return F().armed?'Clear the training hall →':'Visit the quartermaster →'
 if(n===0)return 'Clear the road →'
 if(n===1&&!s.quests.main)return 'Visit '+place(11)
 if((n===2||n===5)&&F()['job'+(n===2?9:10)]&&!F()['paid'+(n===2?9:10)])return 'Return to '+giver(n===2?9:10)+' ←'
 if(n===3&&!F().fork)return 'Choose a crossing'
 if(n===5&&!s.c&&!F().magic)return 'Learn Blast • blue flame'
 if(barrier&&P.x>1450)return barrier.msg
 if(n===5&&!F().sluice)return 'Use '+mechanism()+' →'
 if(n===7&&s.verdict&&s.c&&!F().trial)return place(16)+' →'
 if(n===7&&!s.verdict)return 'Find the chained guard →'
 if(n===8)return 'Enter the ring →'
 let i=({2:0,3:1,6:2})[n]
 return i!==undefined&&!s.keys.includes(i)?targets()[i]+' • upper path':'To '+place(n+1)+' →'
}
function near(){
 if(boss)return
 return objects.filter(o=>(o.type!=='door'&&!(o.type==='switch12'&&trial12?.done)||(o.house&&P.grounded&&!crossing&&!arrival))&&dist(o.x-P.x-17)<(o.pic?.startsWith('n')?182:118)&&dist(G-o.h-P.y-58)<48).sort((a,b)=>dist(a.x-P.x-17)-dist(b.x-P.x-17))[0]
}
function move(dt){
 for(let p of platforms)if(p.lift){
 let y=p.base+Math.sin(gameTime*1.7+(p.phase12??=p.x))*p.lift
 if(ride===p)P.y+=y-p.y
 p.y=y
 }
 let dir=+input.right-+input.left,speed=(s.arron?260:242)*(sprint&&sprint===(dir<0?'a':'d')?1.36:1)
 P.vx+=clamp(dir*speed-P.vx,-dt*2300,dt*2300)
 if(dir)P.facing=dir
 let x=P.x+P.vx*dt
 if(box&&P.y+58>G-52){
 if(x+34>box.x&&P.x+17<box.x){box.x+=Math.max(0,P.vx)*dt*.61;x=box.x-34}
 if(x<box.x+50&&P.x+17>box.x+25){box.x=Math.max(1840,box.x+Math.min(0,P.vx)*dt*.61);x=box.x+50}
 if(box.x>=plate-42)release()
 }
 if(barrier&&x>barrier.x-34){x=barrier.x-34;if(timer<=0)toast(barrier.msg)}
 P.x=clamp(x,0,world.width-35)
 let prev=P.y+58;P.vy+=gravity*dt;P.y+=P.vy*dt;P.grounded=false;ride=null
 if(P.vy>=0){
 let floor=G
 for(let p of platforms)if(P.x+30>p.x&&P.x+4<p.x+p.w&&prev<=p.y+2&&p.y<floor){floor=p.y;ride=p}
 if(P.y+58>=floor){P.y=floor-58;P.vy=0;P.jumps=0;P.grounded=true}else ride=null
 }
 for(let [a,b] of spikes)if(P.x+17>a&&P.x+17<b&&P.y+58>=G-3){
 takeDamage(7);P.x=P.vx<0?b+10:a-70;P.vx=0;toast('Jump between the ledges')
 }
}
function tick(dt){
 if(!panel.hidden)return
 if(boss&&!boss.alive){gameTime+=dt;if(gameTime-fallen12>1.7)victory();return}
 if(crossing){walkThrough(dt);return}
 if(arrival){arrival.t-=dt;if(arrival.t<=0)arrival=null}
 s.t+=dt;gameTime+=dt;timer-=dt;cool-=dt;shield-=dt;black-=dt;s.mp=Math.min(100,s.mp+dt*7)
 if(P.dead){if((down+=dt)>1)menu('The bell still calls','Your discoveries are safe.',[['Retry',()=>visit(s.node,true)],['Journeys',title]],'n0','FALLEN');return}
 let was=P.grounded
 if(activeTouches.size&&[...activeTouches.values()].includes('j')&&!combat.cooldown)act('j')
 move(dt);pickup12();tickTrial(dt);stepSound(dt,was);portals(dt);if(crossing)return
 if(barrier?.mode===2&&magic.projectiles.some(z=>dist(z.x-barrier.x)<48&&z.y>G-180))release()
 updateCombat(dt);if(!panel.hidden)return
 updateEnemies(dt);updateLoot(dt)
 if(boss&&!boss.alive){haz=[];return}
 if(barrier?.mode===3&&!enemies.some(e=>e.elite&&e.alive))release()
 for(let e of enemies){
 if(!e.alive||e.isBoss)continue
 e.x=clamp(e.x,e.anchor-270,e.anchor+270)
 if(e.archer&&e.state!=='damage'&&dist(e.x-P.x)<400&&gameTime>(e.next||0)){haz.push({source:e,x:P.x+17,t:.95,w:54,h:80});e.next=gameTime+3.5}
 }
 if([2,5,6,7].includes(s.node)&&P.x>450&&(!trial12||P.x<trial12.start-150)&&s.c>0&&(weather-=dt)<=0){
 let [h,w,time]=[[0],[64,90,5],[310,55,6],[360,64,4],[65,110,5],[330,56,4],[85,125,5],[345,58,3.8]][s.c]
 haz.push({x:P.x+17,w,h,t:1.2});weather=time
 }
 for(let z of haz){z.t-=dt;if(z.t<=0&&z.t>-.09&&dist(P.x+17-z.x)<z.w&&P.y+58>G-z.h)takeDamage(boss?boss.damage:12+s.c)}
 haz=haz.filter(z=>z.t>-.22)
 cameraX+=(clamp(P.x+17-W*.46+P.vx*.23,0,world.width-W)-cameraX)*Math.min(1,dt*7)
 cy+=(Math.min(0,P.y-188)-cy)*Math.min(1,dt*9)
}
function act(k){
 if(!panel.hidden||P.dead||crossing)return
 let armed=s.c||F().armed,canCast=s.c||F().magic
 if(k==='a'||k==='d'){
 sprint=lastDir===k&&focus-lastTap<.34?k:'';lastTap=focus;lastDir=k
 }
 if(k==='m'&&canCast)return spells()
 if(k==='w')jump()
 if(k==='j'&&armed&&!room&&!combat.cooldown){bark('j');attack()}
 if(k==='l'&&armed&&cool<=0){guardAt=gameTime;shield=1.5+s.levels[3]*.18;cool=6;cue('metal',.5,1.3)}
 if(k==='k'&&canCast&&!room&&!magic.cooldown){if(s.mp<cost())return toast('Mana is recharging');s.mp-=cost();castMagicBlast();bark('k')}
 if(k==='e')near()?.run()
 if(k==='h')drink()
 if(k==='i')bag()
 if(k==='q')atlas();if(k==='atlas')atlas()
 if(k==='escape')pause()
}


function poly(points,col){
 C.beginPath();for(let [x,y] of points)C.lineTo(x,y);C.closePath();C.fillStyle=col;C.fill()
}
function circle(x,y,r,col){C.beginPath();C.arc(x,y,r,0,7);C.fillStyle=col;C.fill()}
function lightAt(x,y,r,col){
 let g=C.createRadialGradient(x,y,1,x,y,r)
 g.addColorStop(0,col+'be');g.addColorStop(.42,col+'46');g.addColorStop(1,col+'00')
 C.save();C.globalCompositeOperation='lighter';rect(x-r,y-r,2*r,2*r,g);C.restore()
}
function shadow(x,y,w){C.fillStyle='#09051977';C.beginPath();C.ellipse(x,y+3,w,6,0,0,7);C.fill()}
function stone(x,y,w,h){
 let out=[1,2,5,14,4,12].includes(bg),ice=bg===5,gold=bg===7
 let fill=ice?'#88accf':gold?'#6a373e':out?'#545553':'#514961'
 if(h<55)block3(x,y,w,h,55,[ice?"#e8f9ff":out?"#6f9154":"#b79f8e","#292134","#191529"])
 let dz=clamp((cameraX+W/2-x-w/2)*.041,-22,22)
 poly([[x,y+3],[x+dz,y-8],[x+w+dz,y-8],[x+w,y+3]],ice?'#e6faff':out?'#76954b':'#b4a092')
 rect(x,y,w,h,'#1a1727')
 for(let j=0;j<h;j+=26)for(let i=-(j%52?30:0);i<w;i+=66){
 let u=x+Math.max(0,i),v=y+j,b=Math.min(i+65,w)-Math.max(i,0),d=Math.min(h-j,25)
 rect(u,v,b,d,fill);rect(u,v,b,3,'#fff1ce47');rect(u+2,v+3,2,d-4,'#ffffff19');rect(u,v+d-5,b,5,'#08041c55');rect(u,v,b,d,'rgba(9,6,22,'+(.14+.11*Math.sin((x+i)*37+j))+')')
 }
 rect(x,y,w,5,ice?'#daf9ff':out?'#b2c85d':gold?'#f38546':'#ccb698')
 if(out&&!ice)for(let i=0;i<w;i+=17)poly([[x+i,y],[x+i+7,y+10+7*Math.sin(i)],[x+i+18,y]],'#7d9738')
 if(h>55){let g=C.createLinearGradient(0,y,0,y+104);g.addColorStop(0,'#09082018');g.addColorStop(1,'#080718');rect(x,y,w,h,g)}
}
function torch(x,y){
 rect(x-4,y,8,35,'#41293a');rect(x-10,y,20,6,'#ca8652')
 let j=4*Math.sin(gameTime*12+x)
 lightAt(x,y-9,95+j,'#ff922c')
 poly([[x-8,y],[x+j,y-32+j],[x+8,y]],'#ffb530');circle(x,y-7,6,'#fffade')
}

function backdrop(){valley12()}
function sceneLabel(text,x,y,color,size){
 if(x<cameraX+15||x>cameraX+W-15)return
 C.save();C.font='bold '+(size||14)+'px Georgia';let pad=C.measureText(text).width/2+13;C.restore()
 label(text,clamp(x,cameraX+pad,cameraX+W-pad),y,color,size)
}
function drawObject(o){
 let {x,h,name,pic,type}=o,y=G-h
 if(x<cameraX-220||x>cameraX+W+220)return
 if(type==='switch12')return
 if(type==='door')return doorView(o)
 if(pic){
 let home=pic[0]==='h';shadow(x,y,home?105:27)
 sprite(pic,x,y,home?235:96+Math.sin(gameTime*2.5+x)*1.6,!home&&x<P.x)
 if(home)lightAt(x,y-35,48,'#ff952b')
 if(type==='request'&&!F()['paid'+o.quest]){
 let a=G-159+Math.sin(focus*4)*4
 frame9(x-19,a-20,38,41,true,gold,11);icon(F()['job'+o.quest]?'cup':s.quests[o.quest]?'q':'bang',x,a,25)
 }else if(dist(P.x-x)<200){let a=G-156+Math.sin(focus*4)*3;frame9(x-20,a-19,40,35,true);icon('e',x,a-1,22);poly([[x-7,a+15],[x+7,a+15],[x,a+22]],gold)}
 if(dist(P.x-x)<360)sceneLabel(name,x,y-(home?246:112),'#ffe5a4',16)
 }
 else if(type==='chest'){
 rect(x-25,y-32,50,32,'#763924');for(let j of [0,16,29])rect(x-25,y-32+j,50,3,'#ffc36a');rect(x-4,y-22,8,15,'#ffd064')
 }else if(type==='trace'){
 lightAt(x,y-35,49,'#50fae7');jewel(x,y-39+Math.sin(focus*4)*4,16,'#71ffeb')
 sceneLabel(name,x,y-82)
 }else if(type==='portal'){
 portal12(x,y)
 }else{
 rect(x-14,y-36,28,36,'#403949');rect(x-19,y-38,38,6,'#bc9867')
 if(type==='fire'){torch(x,y-64);lightAt(x,y-71,50,'#5ee6ff')}
 else if(type==='lever'){poly([[x-6,y-36],[x+16,y-73],[x+22,y-69],[x+5,y-36]],'#e6bc74');circle(x+19,y-71,8,'#ea4a41')}
 else jewel(x,y-54+3*Math.sin(gameTime*4),9,'#ffd15b')
 sceneLabel(name,x,y-95)
 }
}
function drawWorld(){
 backdrop();C.save();C.translate(-Math.round(cameraX),-Math.round(cy))
 stone(Math.floor(cameraX/330)*330,G,W+660,H-G+10)
 for(let [a,b] of spikes){
 rect(a,G-6,b-a,124,bg===7?'#8d3021':'#16335a')
 for(let i=a;i<b;i+=21)poly([[i,G+9],[i+11,G-13+Math.sin(gameTime*4+i)*6],[i+22,G+9]],bg===7?'#ff9c33':'#75dcfe')
 }
 for(let p of platforms)if(p.x>cameraX-300&&p.x<cameraX+W+90){liftArt(p);stone(p.x,p.y,p.w,p.h);if(p.lift)jewel(p.x+p.w/2,p.y+14,6,'cyan')}
 if(box){rect(plate-18,G-7,68,7,'#ffc056');let x=box.x;rect(x,G-52,50,52,'#84472b');C.strokeStyle='#e0a56e';C.lineWidth=4;C.strokeRect(x,G-52,50,52);poly([[x,G-4],[x+6,G-3],[x+50,G-48],[x+43,G-48]],'#d59856')}
 if(barrier){let x=barrier.x;for(let j=0;j<5;j++)rect(x+j*11,-260,6,602,barrier.mode===2?'#4ea9e2':'#3a3045');for(let j=0;j<8;j++)rect(x,G-72*j-40,52,9,'#a68161');jewel(x+25,G-90,15,barrier.mode===2?'#5dbfff':'#ff9242')}
 if(!boss)objects.forEach(drawObject);paintTrial()
 for(let e of enemies){
 if(e.x<cameraX-175||e.x>cameraX+W+160)continue
 if(e.alive)shadow(e.x+e.width/2,G,e.width*.55)
 if(e.isBoss&&s.c===7){royalFight(e)}else if(e.isBoss){
 let t=Math.max(0,.6-e.clock),x=e.x+56+e.facing*32*t
 lightAt(x,G-68,120,e.flash>.04?'#ff924d':'#80193d')
 sprite(!s.c?'w'+(e.clock<.6?4+Math.floor(t*6):Math.floor(gameTime*7)%4):'b'+s.c,x,G+Math.sin(gameTime*3)*4,180+t*20,e.facing>0)
 }else{
 drawEnemy(e)
 if(e.alive&&[2,4,5].includes(s.c)){let x=e.x,y=e.y+e.height*.38;poly([[x,y],[x+e.width,y],[x+e.width*.85,y+e.height*.31]],s.c===4?'#d2edff':'#181424')}
 if(e.alive&&(e.elite||e.archer))label(e.elite?'Sentry':'Archer',e.x+24,e.y-48)
 }
 }
 for(let z of haz){rect(z.x-z.w,G-z.h,z.w*2,z.h,z.t>0?'#ed345855':'#ffcd80e0');rect(z.x-z.w,G-7,z.w*2,7,'#ff5444')}
 coins13();for(let f of effects)jewel(f.x,f.y,f.life*18,'gold')
 if(s.dark||s.spell)for(let b of magic.projectiles)lightAt(b.x,b.y,82,'#9a40ef')
 drawMagicBlast();shadow(P.x+17,G,29)
 actorDepth();if(s.arron){sprite('n2',P.x+17,P.y+58,101+Math.sin(gameTime*13)*2,P.facing>0);}
 else {C.save();if(s.equip[1])C.filter=['none','saturate(.56)','sepia(.28)','hue-rotate(240deg)','hue-rotate(194deg)'][s.equip[1]];drawHistoria();C.restore()}
 if(combat.attacking&&s.equip[0])lightAt(P.x+17+P.facing*45,P.y+20,40,['','#ef8832','#3cbbff','#924aff','#ffcb50'][s.equip[0]])
 drawGear12()
 C.restore();C.restore()
 foreground();if(!panel.hidden)return
 if(crossing)rect(0,0,W,H,'rgba(7,6,19,'+ease(crossing.t/.36)*.86+')');if(black>0)rect(0,0,W,H,'rgba(9,6,24,'+black+')')
 if(boss){label(chapters[s.c][1],W/2,83);rect(W/2-126,94,252,8,'#17111d');rect(W/2-126,94,252*boss.health/boss.maxHealth,8,'#ff5557')}
 else if(timer>0)label(notice,W/2,89,'#ffe6ae',18)
 hud()
}


// Project foreground masonry and platform returns into the side-view camera.
function depthPoint(x,y,z){
 let k=760/(760+z),ox=cameraX+W/2,oy=cy+H*.41
 return [ox+(x-ox)*k,oy+(y-oy)*k]
}
function block3(x,y,w,h,d,colors){
 let a=depthPoint(x,y,0),b=depthPoint(x+w,y,0),c=depthPoint(x+w,y+h,0),f=depthPoint(x,y+h,0),
 A=depthPoint(x,y,d),B=depthPoint(x+w,y,d),D=depthPoint(x+w,y+h,d),E=depthPoint(x,y+h,d)
 poly([a,b,B,A],colors[0]);poly([a,f,E,A],colors[1]);poly([b,c,D,B],colors[1]);poly([c,f,E,D],colors[2])
}
function liftArt(p){
 if(!p.lift)return
 for(let x of [p.x+12,p.x+p.w-12]){
 rect(x-2,-500,4,p.y+505,'#241a28');rect(x,-500,1,p.y+502,'#dfb580')
 for(let i=p.y-8;i>cy-20;i-=19)rect(x-3,i,6,4,'#96744e')
 }
}
function nearLayer(){
 let stoneHall=[3,10,11,15,19,21,22,23,24].includes(bg)
 let snow=bg===5
 let spacing=stoneHall?740:620,parallax=1.29,shift=(cameraX*parallax+190)%spacing
 for(let x=-shift;x<W+140;x+=spacing){
 let range=Math.min(dist(x-(P.x+17-cameraX)),...objects.map(o=>dist(x-o.x+cameraX)))
 C.save()
 C.globalAlpha=(stoneHall?.79:.71)*clamp((range-84)/212,.07,1)
 C.translate(x,Math.round(G-cy*1.1))
 if(stoneHall){
 let g=C.createLinearGradient(-38,0,42,0)
 ;['#080616','#343048','#1b152d','#0d0c20','#53405a'].forEach((v,i)=>g.addColorStop(i*.25,v))
 rect(-37,-850,74,894,g)
 for(let i=-9;i<1;i++){
 let y=i*91
 rect(-37,y,74,4,'#09091c');rect(-37,y+4,74,2,'#ffdfa51e')
 }
 for(let j=0;j<4;j++){let w=64-j*7;rect(-w,36-j*18,w*2,18,g);rect(-w,36-j*18,2*w,2,'#957e77')}
 poly([[37,-340],[159,-390],[283,-431],[360,-407],[124,-371],[37,-306]],'#161528')
 rect(-40,-238,80,5,'#ad8457')
 poly([[-27,-232],[27,-232],[27,-95],[0,-118],[-27,-95]],'#47112c')
 jewel(0,-167,11,'#e0ac63')
 }else{
 let rock=bg===7||bg===6
 for(let i=0;i<9;i++){
 let y=-440+Math.sin(i*47)*66+Math.sin(focus+i)*3
 if(!rock)circle(i*34-121,y,66,snow?'#4976a0':'#10202a')
 let h=Math.sin(i*19)*22+12
 poly([[i*32-99,155],[i*32-64,18-h],[i*32-34,27-h],[i*32-11,135]],snow?'#31435a':'#090f22')
 }
 if(!rock){
 poly([[-66,37],[-22,-102],[-60,-315],[-96,-660],[14,-640],[9,-312],[20,-124],[77,40]],'#111224')
 poly([[10,-110],[55,-221],[151,-286],[203,-287],[74,-195],[8,-50]],'#101427')
 for(let j=0;j<7;j++){let a=j*13-29;poly([[a,-315],[a+6,-311],[a+14,-125],[a+12,-109]],'#b8977c21')}
 }
 }
 C.restore()
 }
}


function foreground(){
 let outside=[1,2,5,14,4,12].includes(bg)
 C.save()
 for(let j=0;j<6;j++){
 let x=j*315-(cameraX*1.24)%315,y=G-cy*1.12+62
 if(outside){
 for(let k=0;k<11;k++){
 let t=x+k*11,h=24+23*Math.sin(7*t*.013)+9*Math.cos(3*k)
 let wind=Math.sin(gameTime*2+j)*4
 poly([[t,y+15],[t-19,y-h],[t+wind,y-h*.46],[t+10+wind,y-h-8],[t+9,y+16]],bg===5?'#20345b':'#101e29')
 }
 }else{
 for(let k=0;k<4;k++){
 rect(x+35*k,y-16,30,36,'#171426');rect(x+35*k,y-16,30,3,'#41334c')
 }
 }
 }
 let v=C.createRadialGradient(W*.5,H*.43,H*.31,W*.5,H*.48,W*.57)
 v.addColorStop(0,'#07062100');v.addColorStop(1,'#03021d9c');rect(0,0,W,H,v)
 C.restore()
}

const keyOf=i=>'historia.reborn.1.'+i
let stored=true,buffer={},auto=0,scale=1
function read(i){try{return JSON.parse(localStorage.getItem(keyOf(i)))||buffer[i]}catch{return buffer[i]}}
function save(){
 if(!slot||!s)return
 s.saved=Date.now()
 let data=JSON.stringify(s);buffer[slot]=JSON.parse(data)
 try{localStorage.setItem(keyOf(slot),data)}catch{stored=false;$('warning').hidden=false}
 auto=8
}
const samples={},lastCue={}
let sprint='',lastDir='',lastTap=-10
const cost=()=>s.spell===1?38:s.spell===2?45:26
function spells(){grid12(false)}
let narrator=true,letters=true,writer=null,stepClock=0,lastRoar=0
function unlock(){
 try{
 if(!sound){
 sound=new (window.AudioContext||window.webkitAudioContext)()
 for(let [k,v] of Object.entries(clips)){
 let raw=atob(v),a=sound.createBuffer(1,(raw.length-44)/2,22050),d=a.getChannelData(0)
 for(let i=0;i<d.length;i++)d[i]=((raw.charCodeAt(i*2+44)|raw.charCodeAt(i*2+45)<<8)<<16>>16)/32768
 samples[k]=a
 }}
 if(sound.state!=='running')sound.resume()
 }catch{}
}
function cue(k,vol=1,rate=1){
 if(!sound||!fx||!samples[k])return
 let now=sound.currentTime
 if(now-(lastCue[k]??-10)<(k==='ink'?.041:.06))return
 lastCue[k]=now
 let a=sound.createBufferSource(),g=sound.createGain()
 a.buffer=samples[k];a.playbackRate.value=rate*(.976+Math.random()*.048)
 g.gain.value=fx*vol*.76;a.connect(g);g.connect(sound.destination);a.start()
}
function stepSound(dt,was){
 if(!was&&P.grounded)cue('land',.65)
 if(P.grounded&&dist(P.vx)>30){
 stepClock-=dt;if(stepClock<=0){cue(sprint?'run':bg===5?'snow':bg===2?'grass':bg===15?'gravel':'step',1,bg===2?.77:1);stepClock=sprint?.175:.24}
 }else stepClock=0
 for(let e of enemies)if(e.alive&&dist(e.x-P.x)<380&&focus>lastRoar&&focus>(e.call||0)){
 cue(e.isBoss?'roar':e.type,.69);lastRoar=focus+1.3;e.call=focus+5+Math.random()*3
 }
}
function speakClip(w,t){
 if(!sound||typeof speechBank==='undefined'||!speechBank[t])return false
 try{
 const raw=atob(speechBank[t]),pcm=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++)pcm[i]=raw.charCodeAt(i)
 w.voice=true
 sound.decodeAudioData(pcm.buffer,buffer=>{
 if(writer!==w||!w.voice)return
 let a=sound.createBufferSource(),g=sound.createGain()
 a.buffer=buffer;if(a.playbackRate)a.playbackRate.value=/died|grief|sorry|fading|lost|freeing|love|kneel/i.test(t)?.91:/!|run|hurry|quick/i.test(t)?1.07:/[?]/.test(t)?1.025:.98;a.connect(g);g.connect(sound.destination)
 g.gain.value=.92;w.source=a;w.started=true;a.start()
 },()=>{w.voice=false})
 return true
 }catch{w.voice=false;return false}
}
function stopVoiceOnly(){if(writer?.source)try{writer.source.stop()}catch{};if(writer?.voice){window.speechSynthesis?.cancel();writer.voice=false}}
function stopSpeech(){stopVoiceOnly();
 if(writer&&(writer.voice||narrator))try{window.speechSynthesis.cancel()}catch{}
 writer=null
}
function writeLine(node,t,name){
 if(slot&&s?.memory){let line=[s.c,name,t];if(!s.memory.some(z=>z[1]===name&&z[2]===t&&z[0]===s.c))s.memory.push(line)}
 stopSpeech();let w=writer={node,t,pos:0,count:0,voice:false}
 node.textContent=''
 if(letters&&!narrator)cue('talk'+(/Jalaal|Tomas/.test(name)?1:/Historia/.test(name)?0:/Mira/.test(name)?3:2))
 if(narrator&&speakClip(w,t))return
 if(narrator&&window.speechSynthesis)try{
 let u=new SpeechSynthesisUtterance(t)
 u.lang='en-IN';u.rate=1;u.pitch=/Jalaal|Soren|Tomas|Arron/.test(name)?.86:1.08
 u.onerror=()=>w.voice=false
 u.onstart=()=>{w.started=true};w.voice=true;window.speechSynthesis.speak(u)
 }catch{w.voice=false}
}
function typeStep(dt){
 let w=writer;if(!w||w.pos>=w.t.length)return
 if(w.voice&&!w.started&&w.count>50)w.voice=false;w.count+=dt*38;let i=Math.floor(w.count)
 if(i>w.pos){w.pos=Math.min(i,w.t.length);w.node.textContent=w.t.slice(0,w.pos)
 if(letters&&!w.voice&&i%2&&!/\s/.test(w.t[i-1]))cue('ink',.96,1+Math.random()*.27)}
}
function reveal(){
 if(!writer||writer.pos>=writer.t.length)return false
 writer.node.textContent=writer.t;writer.pos=writer.t.length;return true
}
function advance(){if(!reveal())nextLine()}
function bark(k){if(k==='j')cue(++feet%2?'swing':'swipe');if(k==='k')cue(s.spell===1?'lance':s.dark?'dark':'blast')}

// The canvas shares a 450-unit drawing space with the touch targets.
const cream='#fff2d0',gold='#eabd74',mist='#c4d5e9',ink='#100e24'
let screenUI=null,alpha=.93,leftHand=false,layout=0,ach=[],hintClock=0,hintText='',flashKey=0
const paths9={
 bang:'M17 3H31L28 29H20ZM18 34H30V46H18Z',
 a:'M35 5L9 24L35 43L39 37L23 24L39 11Z',
 d:'M13 5L39 24L13 43L9 37L25 24L9 11Z',
 w:'M3 29L24 4L45 29L30 23L30 36H18V23ZM12 38H36L31 43H17Z',
 j:'M42 3L40 16L20 34L27 40L24 44L15 36L7 44L3 40L11 32L4 25L8 21L15 27L31 6ZM18 28L37 10L20 31Z',
 l:'M24 3L43 10Q43 36 24 46Q5 36 5 10ZM24 10V38Q36 29 36 15Z',
 k:'M29 2Q29 17 38 15Q54 37 26 45Q37 30 23 23Q12 33 21 45Q-4 38 10 17L15 25Z',
 h:'M15 3H33V9H29V15A15 15 0 1 1 19 15V9H15ZM22 9V18L15 24H33L26 18V9Z',
 q:'M3 8Q14 4 22 11V43Q14 36 3 39ZM45 8Q34 4 26 11V43Q34 36 45 39Z',
 escape:'M10 7H20V41H10ZM28 7H38V41H28Z',
 e:'M3 7H45V35H24L11 45V35H3ZM10 18V24H16V18ZM21 18V24H27V18ZM32 18V24H38V18Z',
 heart:'M24 44L5 25C-7 9 13 -2 24 11C35 -2 55 9 43 25Z',
 music:'M16 8L41 3V34A8 6 0 1 1 36 28V14L21 17V38A8 6 0 1 1 16 32Z',
 fx:'M4 17H13L25 6V42L13 31H4ZM30 14Q42 24 30 34L28 30Q35 24 28 18ZM36 6Q56 24 36 42L33 38Q49 24 33 10Z',
 play:'M12 5L42 24L12 43Z',
 star:'M24 1L31 16L47 18L35 29L38 45L24 37L10 45L13 29L1 18L17 16Z',
 cup:'M11 5H37V9H46Q46 27 32 27L27 31V37H36V43H12V37H21V31L16 27Q2 27 2 9H11ZM11 13H7Q7 21 13 22ZM37 13H41Q41 21 35 22Z',
 map:'M2 10L16 5V38L2 43ZM19 5L30 11V43L19 38ZM33 11L46 5V38L33 43Z',
 case:'M5 13H43V42H5ZM15 13V5H33V13H28V9H20V13ZM9 20H39V24H27V29H21V24H9Z',
 gear:'M19 3H29L31 9L37 8L43 15L40 21L46 24L43 33L36 34L34 41L25 45L20 39L13 41L6 34L8 28L2 24L5 15L12 14L13 7ZM24 15A9 9 0 1 0 24 33A9 9 0 1 0 24 15Z',
 home:'M2 23L24 4L46 23H40V43H28V29H20V43H8V23Z',
 plus:'M20 6H28V20H42V28H28V42H20V28H6V20H20Z',
 minus:'M6 20H42V28H6Z',
 back:'M22 4L2 22L22 40V29Q36 28 45 43Q47 18 22 15Z',
 full:'M4 4H20V10H10V20H4ZM44 4V20H38V10H28V4ZM4 44V28H10V38H20V44ZM44 44H28V38H38V28H44Z',
 hand:'M12 25V8Q15 4 18 8V20H19V4Q22 0 25 4V20H26V7Q29 3 32 7V22H33V13Q36 9 39 13V32L33 43H17L3 26Q4 20 12 25Z',
 tick:'M3 23L10 17L20 29L39 8L45 14L20 41Z',
 person:'M24 4A10 10 0 1 1 24 24A10 10 0 1 1 24 4ZM5 44Q6 26 24 26Q42 26 43 44Z',
 save:'M5 5H35L43 13V43H5ZM12 7V18H32V7ZM13 25V39H35V25Z',
}
const vector={}
function icon(k,x,y,size,c=cream){
 C.save();C.translate(x-size/2,y-size/2);C.scale(size/48,size/48)
 let p=vector[k]??=new Path2D(paths9[k]);C.fillStyle=c;C.fill(p,'evenodd');C.restore()
}
function blend(y,h,...colors){
 let g=C.createLinearGradient(0,y,0,y+h);colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g
}
function words(t,x,y,n=18,color=cream,align='center',family='sans-serif',limit=1000){
 C.save();C.fillStyle=color;C.textAlign=align;C.textBaseline='middle';C.font='bold '+n+'px '+family;C.shadowBlur=3;C.shadowColor='#080619';C.shadowOffsetY=2;C.fillText(t,x,y,limit);C.restore()
}
function bevel(x,y,w,h,fill,cut=8){
 poly([[x+cut,y],[x+w-cut,y],[x+w,y+cut],[x+w,y+h-cut],[x+w-cut,y+h],[x+cut,y+h],[x,y+h-cut],[x,y+cut]],fill)
}
function frame9(x,y,w,h,hi=false,rim=gold,cut=9){
 bevel(x,y+3,w,h,'#070718ae',cut)
 bevel(x,y,w,h,blend(y,h,'#fff2c9',rim,'#876345'),cut)
 bevel(x+1.8,y+1.8,w-3.6,h-3.6,blend(y,h,...(hi?['#dc6061','#ac2b4b','#54122f']:['#414569','#21233e','#111025'])),cut-1)
 rect(x+cut,y+3,w-cut*2,1,'#ffffff40')
}
function elementBox(el,x,y,w,h){
 let vw=Math.round(canvas.width/dpr);let key=[x,y,w,h,vw].join('/')
 if(el.geom===key)return
 el.geom=key
 Object.assign(el.style,{left:x/vw*100+'%',top:y/H*100+'%',width:w/vw*100+'%',height:h/H*100+'%'})
}
function controls(){
 let held=[...activeTouches.values()]
 let target=crossing?null:near(),talk=target?.actor||target?.pic?.startsWith('n')||target?.name==='Talk'
 let armed=!!(s.c||F().armed)&&!room,magicOpen=!!(s.c||F().magic)&&!room
 let bottom=H-14,sz=scale,ax=W-20,other=20,flip=leftHand
 function tap(k,x,y,w,h,show=true){
 let el=$(k);el.hidden=!show;if(!show)return false
 elementBox(el,x-w/2,y-h/2,w,h);return true
 }
 function action(k,X,Y,w,h,show=true){
 let x=flip?W-X:X,y=Y
 if(!tap(k,x,y,w,h,show))return
 let press=held.includes(k),rest=(k==='k'?(magic.cooldown||s.mp<cost()):k==='l'?cool>0:false)
 C.save();C.globalAlpha=alpha*(rest?.65:1);C.translate(x,y+(press?3:0))
 if(press)C.scale(.95,.95)
 let a=w/2-4,b=h/2-5,z=k==='j'?'#ffac82':k==='w'?'#9bf2f3':k==='k'?(s.dark?'#da87ff':'#77ceff'):k==='l'?'#fbd181':'#ebd9a3'
 C.globalAlpha*=press?.96:.67
 let path=new Path2D(({a:'M0 48Q36 -3 99 4L87 49L99 96Q27 100 0 48',d:'M100 48Q64 -3 1 4L13 49L1 96Q73 100 100 48',w:'M50 1Q101 23 98 98Q50 76 2 98Q-1 23 50 1',j:'M2 98Q2 0 99 2L87 80Q54 100 2 98',l:'M4 12Q50 -6 96 12Q92 80 50 98Q8 80 4 12',k:'M5 76Q5 15 80 2Q107 41 88 96Q26 96 5 76'})[k])
 C.save();C.translate(-a,-b);C.scale(a/50,b/50);C.fillStyle=blend(0,100,z+'d2','#1d294aa8','#060f26f0');C.fill(path);C.lineWidth=2.3;C.strokeStyle=z;C.stroke(path);C.restore();C.globalAlpha=press?1:alpha*.93
 if(rest){icon(k,0,0,h*.45,z);words((k==='k'&&s.mp<cost())?Math.ceil((cost()-s.mp)/7):Math.ceil(k==='k'?magic.cooldown:cool),a*.54,-b*.46,17)}
 else icon(k==='k'&&s.spell?(s.spell===1?'star':'music'):k,0,k==='w'?4:0,Math.min(h*.59,w*.63),press?'white':z)
 C.restore()
 }
 let b=bottom-45*sz
 action('a',other+49*sz,b,98*sz,88*sz);action('d',other+147*sz,b,98*sz,88*sz)
 action('j',ax-164*sz,b,112*sz,91*sz,armed)
 action('w',ax-54*sz,b-6*sz,107*sz,101*sz)
 action('l',ax-145*sz,b-83*sz,83*sz,73*sz,armed)
 action('k',ax-62*sz,b-94*sz,94*sz,74*sz,magicOpen)
 let px=flip?W-ax+262*sz:ax-262*sz
 if(tap('h',px,b,76*sz,82*sz,s.boughtHeal&&s.potions>0)){
 C.save();C.globalAlpha=alpha;C.translate(px,b);C.scale(sz,sz)
 bevel(-34,-35,68,71,'#dfa473',18);bevel(-32,-33,64,67,blend(-33,67,'#77223be0','#151326ed'),17)
 bottle13(-2,-2,29);words(s.potions,20,22,17);C.restore()
 }
 let width=talk||target?.house?164:108,tx=ax-width/2,ty=bottom-((magicOpen||armed)?221:155)*sz
 if(flip)tx=W-tx
 if(tap('interact',tx,ty,width,76,!!target)){
 let el=$('interact');el.setAttribute?.('aria-label',talk?'Talk':target.name)
 frame9(tx-width/2,ty-32,width,64,true,gold,18)
 icon(target.house?'home':talk?'e':target.type==='chest'?'case':target.type==='portal'?'portal':'hand',tx,ty,44)
 if(talk||target.house){icon('d',tx+53,ty,20,gold);icon('a',tx-53,ty,20,gold)}
 }
}
function hud(){
 $('map10').hidden=true;meter13();wallet13(W-118,35)
 let x=W/2
 for(let [k,cx] of [['escape',36],['q',W-39]]){
 elementBox($(k),cx-32,4,64,66);bevel(cx-26,10,52,50,'#091629c9',13);icon(k,cx,35,30)
 }
 for(let i=0;i<2;i++){
 let y=14+26*i,v=i?s.mp/100:P.health/P.maxHealth,c=i?'#66dafa':'#ff8e91',w=Math.min(189,W*.211)
 bevel(81,y,w,20,'#edca94',8);bevel(82,y+1,w-2,18,'#19172b',8)
 if(v>.02)bevel(85,y+3,(w-8)*v,14,blend(y,18,'#fff3cf',c,i?'#295ccd':'#a4234c'),Math.min(6,v*60))
 for(let j=1;j<5;j++)rect(85+j*(w-8)/5,y+3,1,14,'#0b183c66')
 icon(i?'k':'heart',81,y+10,26,'#10162c');icon(i?'k':'heart',81,y+10,21,c)
 }
 $('m').hidden=!(s.c||F().magic)
 elementBox($('m'),67,31,187,39)
 bevel(x-123,6,246,55,'#07172c99',19)
 words('LEVEL  '+s.rank+'   ·   '+(s.c+1)+'/8',x,20,12,gold)
 words(place(s.node),x,42,20,cream,'center','serif',223)
 let g=goal()
 if(g!==hintText){hintText=g;hintClock=focus+4}
 if(!boss&&focus<hintClock&&timer<=0&&(!trial12||P.x<trial12.start))label(g,x,87,cream,16)
 controls();hint12()
}

function openUI(name,list,draw){panel.dataset.screen=name;
 stopSpeech();clearKeys();ui.hidden=true;panel.hidden=false;panel.className='canvasUI';panel.innerHTML=''
 let buttons=list.map(([name,fn])=>{
 let b=document.createElement('button');b.textContent=name
 b.onclick=()=>{cue('tap');fn()};panel.append(b);return b
 })
 let tab=['World','Gear','Charms','Quest','History'].indexOf(name)
 if(tab>=0){
 let entries=[['Map',atlas],['Inventory',()=>gearPage()],['Charms',()=>charms12()],['Story',journal]]
 entries.forEach(([t,fn])=>{let b=document.createElement('button');b.textContent=t;b.onclick=fn;panel.append(b);buttons.push(b)})
 }
 screenUI=()=>{
 let orig=W
 if(tab>=0)W-=78
 try{draw((i,x,y,w,h)=>elementBox(buttons[i],x,y,w,h))}finally{W=orig}
 if(tab>=0){rect(W-78,0,78,H,'#0c1527');['map','case','star','q'].forEach((k,i)=>{let y=66+i*105;frame9(W-71,y-39,64,78,i===Math.min(tab,3));icon(k,W-39,y,34);elementBox(buttons[list.length+i],W-77,y-50,76,100)})}
 }
 screenUI()
}
function heading(t,back,tag='H I S T O R I A'){
 rect(0,0,W,H,'#07071ab9')
 let x=W/2
 words(tag,x,28,12,gold)
 words(t,x,62,36,cream,'center','serif',316)
 for(let sign of [-1,1]){let a=x+sign*170;rect(a,63,sign*120,1,'#ebc98799');jewel(a,63,4,gold)}
 frame9(24,20,62,53);icon('back',55,46,30)
 back(0,14,10,82,75)
}
function sky12(){
 rect(0,0,W,H,blend(0,H,'#15253f','#466a84','#e8ac8a','#633f60'))
 for(let i=0;i<61;i++)circle((37*i+focus*1.5)%W,(i*67)%198, i%3===1?1.2:.65,'#fffaf699')
 lightAt(W*.26,110,85,'#edbd8f');circle(W*.26,110,30,'#fff1c5')
 for(let i=0;i<4;i++){
 let p=[[0,H]]
 for(let x=0;x<=W+9;x+=9){let u=x+focus*(i+1)*1.4;p.push([x,246+48*i+30*Math.sin(.014*u+i)+19*Math.cos(.021*u+3*i)+6*Math.sin(.084*u)])}
 p.push([W,H]);poly(p,['#656184','#3b506b','#233a57','#101e35'][i])
 }
 for(let j=0;j<70;j++){
 let x=j*W/69,y=417+27*Math.sin(j*.31),h=16+36*Math.sin(j*21)**2
 for(let t=0;t<3;t++)poly([[x-11-t*3,y+t*h*.25],[x,y-h+t*h*.29],[x+11+t*3,y+t*h*.25]],'#0c1a2c')
 rect(x-2,y,4,88,'#0c1a2c')
 }
 rect(0,0,W,H,blend(0,H,'#0715280a','#11172a22','#070f21ab'))
}
function title(){
 slot=0;film=null;reset();scene=20
 let entries=[['Continue',()=>select(false),'play'],['New Game',()=>select(true),'plus'],['Options',()=>settings(title),'gear'],['Exit',exit12,'x']]
 let pick=[1,2,3,4].some(read)?0:1
 openUI('Home',entries,hit=>{
 let x=W*.223,w=Math.min(345,W*.309),u=W*.796-w/2
 for(let i=1;i<=38;i++){
 let a=i*81%W+Math.sin(focus*.57+i)*19,b=H*.78+48*Math.sin(i*39)-56*Math.sin(i*3+focus*.48)
 C.save();C.globalAlpha=.46+.34*Math.sin(i+focus*1.5);lightAt(a,b,6,'#ffcb54');circle(a,b,1.4,'#fffba0');C.restore()
 }
 let span=W*.17
 for(let dir of [-1,1]){
 rect(x+dir*14,156,dir*span*.78,1,'#f3cd8caa')
 jewel(x+dir*(14+span*.78),156,3,gold)
 }
 jewel(x,156,7,gold)
 C.save();C.shadowColor='#060c19';C.shadowBlur=16
 let size=Math.min(W*.075,96)
 words('HISTORIA',x,211,size,'#734622','center','serif',W*.383)
 words('HISTORIA',x,208,size,blend(208-size*.36,size*.75,'#fff9de','#ffe7ad','#d89749','#ffe4a0'),'center','serif',W*.383)
 words('T H E   B A T T L E   O F   L O V E',x,270,15,'#ffe6c6','center','serif',W*.315)
 C.restore()
 entries.forEach(([name,,key],i)=>{
 let y=79+i*76,active=i===pick,g=C.createLinearGradient(u,0,u+w,0)
 g.addColorStop(0,active?'#8c2f3fee':'#0b1b30ed');g.addColorStop(.8,active?'#64152ac9':'#0c1f3399');g.addColorStop(1,'#091b2e00')
 poly([[u-15,y+31],[u+11,y],[u+w,y],[u+w,y+62],[u+11,y+62]],g)
 for(let off of [0,62])rect(u+10,y+off,w-19,1,active?'#f9d595bd':'#bdc9dc57')
 poly([[u+9,y-1],[u-17,y+31],[u+9,y+63],[u-13,y+31]],active?'#ffdf9a':'#bb9979')
 icon(key,u+33,y+31,26,active?cream:gold)
 words(name,u+68,y+31,26,cream,'left','serif',w-75)
 hit(i,u-15,y,w+15,68)
 })
 })
}
function dawn(){
 let a=art.dawn0
 if(!a?.naturalWidth)return sky12()
 let scale=Math.max(W/a.naturalWidth,H/a.naturalHeight),w=a.naturalWidth*scale,h=a.naturalHeight*scale
 C.drawImage(a,(W-w)/2,(H-h)*.47,w,h)
 let g=C.createLinearGradient(0,0,W,0)
 for(let [t,z] of [[0,'#061020a8'],[.23,'#0610206b'],[.44,'#06102000'],[.56,'#06102000'],[.76,'#0610206b'],[1,'#0610209c']])g.addColorStop(t,z)
 rect(0,0,W,H,g)
}

function exit12(){location.href='historia://exit'}
function select(create=false){
 let slots=[1,2,3,4].map(read)
 function pick(i,replace=false){
 let a=slots[i]
 if(a&&(create||replace))return menu('Replace journey '+(i+1)+'?','Only this journey will be erased.',[['Cancel',()=>select(false)],['Replace',()=>load(i,null)]],'','ROYAL ARCHIVE')
 load(i,a)
 }
 function load(i,a){
 slot=i+1;s=progression=a||fresh()
 if(!a){s.node=-4;s.check=160}
 if([9,10].includes(s.node)&&!s.quests[s.node])s.quests[s.node]=1
 hintText='';visit(s.node,true);if(s.won)victory();else if(!a)prologue()
 }
 let options=slots.map((a,i)=>[(a?'Continue ':'Start ')+(i+1),()=>pick(i)])
 options.push(['Back',title])
 let filled=[]
 slots.forEach((a,i)=>{if(a){filled.push(i);options.push(['Replace '+(i+1),()=>pick(i,true)])}})
 openUI('Journeys',options,hit=>{
 heading('Choose a journey',(_, ...args)=>hit(4,...args))
 let w=Math.min(380,W*.433),h=137
 slots.forEach((a,i)=>{
 let x=W/2+(i%2?9:-w-9),y=102+Math.floor(i/2)*155
 frame9(x,y,w,h,false,a?gold:'#716583',14)
 hit(i,x,y,w,h)
 if(a){
 let pic=art['bg'+(rooms[a.node]?.[1]??regions[a.c][1][a.node]??3)]
 C.save();C.beginPath();C.rect(x+7,y+7,w-14,h-14);C.clip()
 if(pic?.naturalWidth)C.drawImage(pic,x+4,y+3,w-8,h-6)
 let g=C.createLinearGradient(x,y,x+w,y);g.addColorStop(0,'#070920fb');g.addColorStop(.71,'#0909229d');g.addColorStop(1,'#190e2922')
 rect(x,y,w,h,g);C.restore()
 words('0'+(i+1)+'   /   '+(a.finished?'COMPLETE':'CHAPTER '+(a.c+1)),x+20,y+26,14,gold,'left')
 words(a.nickname||chapters[a.c][0],x+20,y+58,23,cream,'left','serif',w-85)
 words('Lv '+a.rank+'   ·   '+Math.floor(a.t/60)+' min   ·   '+a.gold+' G',x+20,y+100,15,mist,'left')
 icon('play',x+w-39,y+97,32)
 frame9(x+w-52,y+9,40,38);icon('plus',x+w-32,y+28,21)
 hit(5+filled.indexOf(i),x+w-65,y,65,56)
 }else{
 words('0'+(i+1),x+23,y+23,14,mist)
 icon('plus',x+w/2,y+68,48,gold)
 }
 })
 })
}
function honours(back=title){
 let marks=medals()
 openUI('Honours',[['Back',back]],hit=>{
 heading('Honours',hit)
 for(let i=0;i<8;i++){
 let x=W/2+(i%4-1.5)*174,y=100+Math.floor(i/4)*158
 frame9(x-80,y,160,146,false,marks[i]?gold:'#55566f')
 C.save();C.globalAlpha=marks[i]?1:.26;sprite('b'+i,x,y+98,94);C.restore()
 words('BELL '+(i+1),x,y+120,16,marks[i]?gold:mist)
 if(marks[i])icon('star',x+54,y+24,24,gold)
 }
 })
}
function medals(){
 let m=ach.slice()
 for(let i=1;i<=4;i++){let a=read(i);if(a)for(let j=0;j<a.c+(a.won?1:0);j++)m[j]=true}
 return m
}
function renameJourney(back){
 menu('Journey name','<input id="nickname" maxlength="18" placeholder="Journey '+slot+'" autocomplete="off">',[['Save',()=>{s.nickname=$('nickname').value.trim().slice(0,18);save();back()}]],'','ROYAL ARCHIVE',back)
 $('nickname').value=s.nickname||'';$('nickname').focus()
}
function prefs(){
 try{localStorage.setItem('historia.voice.enabled',narrator?'1':'0');localStorage.setItem('historia.mix2',JSON.stringify({music,fx,scale,leftHand,alpha,narrator,letters,ach}))}catch{}
}
Object.assign(paths9,{
 lock:'M8 20H11V15A13 13 0 0 1 37 15V20H40V44H8ZM17 20H31V15A7 7 0 0 0 17 15ZM21 28V37H27V28Z',
 armour:'M11 4L18 6Q24 19 30 6L37 4L46 15L39 22L35 19L39 41L24 46L9 41L13 19L9 22L2 15ZM20 21L24 34L28 21Z',
 portal:'M24 2A20 22 0 1 0 24 46A20 22 0 1 0 24 2ZM24 8A14 16 0 1 0 24 40A14 16 0 1 0 24 8ZM15 25L26 12L24 22H34L21 36L24 25Z',
 x:'M6 12L12 6L24 18L36 6L42 12L30 24L42 36L36 42L24 30L12 42L6 36L18 24Z',
 skip:'M4 9L23 24L4 39ZM21 9L38 24L21 39ZM39 8H45V40H39Z',
 eye:'M2 24Q24 -9 46 24Q24 57 2 24ZM24 13A11 11 0 1 1 24 35A11 11 0 1 1 24 13ZM24 19A5 5 0 1 0 24 29A5 5 0 1 0 24 19Z',
 mirror:'M4 24L17 9V39ZM44 24L31 9V39ZM22 4H26V44H22Z',
 boots:'M11 5H30V25L45 35V42H7L5 34L12 23ZM15 10V15H26V10Z',
 shop:'M7 14H41L45 44H3ZM15 14Q15 -1 24 1Q33 -1 33 14H28Q28 6 24 6Q20 6 20 14ZM24 20L17 29L24 38L31 29Z'
})
function glyphButton(b,name,index){
 let key=({'Skip':'skip','Accept quest':'tick','Not now':'x',Cancel:'x',Replace:'tick',Back:'back',Continue:'play','Next  ›':'d','Save':'save','Fight':'j','Trade':'shop','Atlas':'map','Travel':'portal','Title':'home','Retry':'back','Journeys':'home','Travel onward':'d','Claim reward':'cup','Name journey':'person'})[name]
 let caption=!key||['Trade','Claim reward','Name journey'].includes(name)
 if(!key)key=/Blast/.test(name)?'k':/lance/.test(name)?'star':/Eclipse/.test(name)?'music':/Magic/.test(name)?'k':/Sword/.test(name)?'j':/Health/.test(name)?'heart':/tonic|Heal/.test(name)?'h':/ G$/.test(name)?'shop':''
 if(!key)key=['star','k','l'][index%3];b.setAttribute?.('aria-label',name);b.title=name
 let v=key?'<svg viewBox="0 0 48 48"><path fill="currentColor" fill-rule="evenodd" d="'+paths9[key]+'"/></svg>':String(index+1)
 b.innerHTML='<i>'+v+'</i>'
 if(caption){
 let c=document.createElement('span');c.textContent=name;b.append(c);b.className='caption'
 }
 b.dataset&&(b.dataset.symbol=key)
}
function settings(back){
 let rows=[['music','Music',()=>music/.54,v=>music=v*.54],['fx','Effects',()=>fx,v=>{fx=v;cue('step',2)}],['hand','Size',()=>(scale-.9)/.3,v=>scale=.9+.3*v],['eye','Opacity',()=>(alpha-.4)/.6,v=>alpha=.4+.6*v]]
 let actions=[['Back',back]]
 for(let [k,name,get,set] of rows)for(let n of [-1,1])actions.push([name+(n>0?' up':' down'),()=>{set(clamp(get()+n*.125,0,1));prefs()}])
 let switches=[['mirror','Mirror',()=>leftHand,()=>leftHand=!leftHand],['q','Typing',()=>letters,()=>letters=!letters],['fx','Spoken dialogue',()=>narrator,()=>{narrator=!narrator}],['full','Fullscreen',()=>immersiveMode,()=>{immersiveMode=!immersiveMode;location.href=immersiveMode?'historia://full':'historia://bars'}]]
 for(let [,name,,set] of switches)actions.push([name,()=>{set();prefs()}])
 openUI('Settings',actions,hit=>{
 heading('Settings',hit)
 let x=W/2-315
 rows.forEach(([k,name,get],i)=>{
 let y=129+i*79
 icon(k,x+25,y,42,gold)
 for(let j=0;j<2;j++){let xx=x+96+j*278;frame9(xx-27,y-25,54,50);icon(j?'plus':'minus',xx,y,24);hit(1+2*i+j,xx-34,y-34,68,68)}
 for(let j=0;j<8;j++)bevel(x+141+j*24,y-12,20,24,j<Math.round(get()*8)?'#65dfd3':'#3e3a53',4)
 })
 switches.forEach(([k,name,get],i)=>{
 let xx=x+438+i%2*110,y=99+Math.floor(i/2)*155
 frame9(xx,y,99,137,get());icon(k,xx+49,y+50,45)
 let v=!!get()
 if(i===2&&typeof speechBank==='undefined'&&!window.speechSynthesis)icon('x',xx+49,y+105,20)
 else {bevel(xx+24,y+94,50,21,v?'#4ce0bb':'#060917',9);circle(xx+(v?63:35),y+104,8,cream)}
 hit(i+9,xx,y,99,137)
 })
 })
}


function pause(){
 save()
 let list=[['Resume',closeUI,'play'],['Credits',()=>credits(pause),'person'],['Skills',skills,'star'],['Map',atlas,'map'],['Honours',()=>honours(pause),'cup'],['Settings',()=>settings(pause),'gear'],['Save & quit',leaveGame,'home'],['Save',()=>{save();done('Journey saved')},'save']]
 openUI('Pause',[...list,['Back',closeUI]],hit=>{
 heading(place(s.node),(_, ...args)=>hit(8,...args),'CHAPTER '+(s.c+1)+'    /    JOURNEY '+slot)
 words(goal(),W/2,105,18,mist)
 list.forEach(([name,,k],i)=>{
 let x=W/2+(i%4-1.5)*157,y=144+Math.floor(i/4)*140
 frame9(x-71,y,142,123,i===0,gold,20);icon(k,x,y+61,57,cream)
 if(i===2&&s.points)jewel(x+44,y+22,9,'#65fbe5')
 hit(i,x-72,y,144,126)
 })
 })
}


function atlas(){
 let points={0:[24,255],1:[34,213],2:[45,249],3:[55,186],4:[64,237],5:[73,186],6:[82,232],7:[91,180],8:[81,91],9:[46,335],10:[68,99],11:[25,134],12:[43,120],13:[65,325]}
 if(!s.c)Object.assign(points,{'-4':[6,325],'-3':[14,243],'-2':[7,166],'-1':[15,99]})
 else {points[16]=[92,88];points[0]=[15,220]}
 if(s.c===4)points[15]=[54,105]
 let route=[...(!s.c?[-4,-3,-2,-1]:[]),0,1,2,3,4,5,6,7,...(s.c?[16]:[]),8]
 let edges=route.slice(1).map((n,i)=>[route[i],n]).concat([[1,11],[1,12],[2,9],[4,13],[5,10]])
 if(points[15])edges.push([3,15],[15,5])
 let nodes=Object.keys(points).map(Number),selected=s.node
 let colors=['#ffe9bb','#98edac','#bfa1ff','#a9e6ff','#82eeff','#eaa6fe','#ffb66d','#ff8d9e']
 let allow=n=>seen(n)&&[1,4,11,12,13].includes(n)&&!s.arron&&!boss&&s.node!==n
 let list=[['Back',closeUI],...nodes.map(n=>[place(n),()=>{if(selected===n&&allow(n)){cue('portal');visit(n)}else selected=n}]),['Travel',()=>{if(allow(selected)){cue('portal');visit(selected)}}]]
 openUI('World',list,hit=>{
 let a=art.bg25
 if(a.naturalWidth)C.drawImage(a,0,0,W,H)
 rect(0,0,W,H,['#15142b36','#09301a5c','#25114455','#10214742','#20587d5c','#300c505c','#621f0a61','#270b3066'][s.c])
 rect(0,0,W,H,blend(0,H,'#09091bc9','#09091b00','#05041319','#080619c9'))
 words(chapters[s.c][0],W*.5,32,27,cream,'center','serif')
 frame9(16,11,60,49);icon('back',46,36,30);hit(0,6,3,78,65)
 function xy(n){return [points[n][0]*W/100,points[n][1]]}
 C.save()
 for(let [i,j] of edges){
 let [x,y]=xy(i),[u,v]=xy(j)
 C.beginPath();C.moveTo(x,y);C.quadraticCurveTo((x+u)/2,(y+v)/2+13,u,v)
 C.strokeStyle='#0c0929b8';C.lineWidth=7;C.stroke()
 C.setLineDash([5,5]);C.strokeStyle=seen(i)&&seen(j)?'#ffe2a6':'#bbb9c673';C.lineWidth=3;C.stroke();C.setLineDash([])
 }
 C.restore()
 nodes.forEach((n,i)=>{
 let [x,y]=xy(n),now=s.node===n,sel=n===selected,w=sel?53:46
 if(sel)lightAt(x,y,52,colors[s.c])
 frame9(x-w/2,y-w/2,w,w,now,seen(n)?colors[s.c]:'#79758a',13)
 let sym=n===8?'cup':n===12?'j':n===13?'h':n===14?'l':n===11?'person':[1,4].includes(n)?'home':n>=9?'case':n===0?'d':n<0?'star':'k'
 icon(seen(n)?sym:'lock',x,y,25,seen(n)?cream:'#aca6b9')
 if(now){let v=y-32+Math.sin(focus*4)*3;poly([[x-9,v-10],[x+9,v-10],[x,v]],'#ffe57a')}
 if(sel)rect(x-14,y+29,28,3,'#fff1ae')
 hit(i+1,x-29,y-29,58,58)
 })
 let x=W/2
 frame9(x-248,374,496,62)
 icon(selected===s.node?'person':seen(selected)?'tick':'lock',x-216,405,29,gold)
 words(place(selected),x-22,405,22,cream,'center','serif',325)
 icon('portal',x+206,405,36,allow(selected)?'#69f6fc':'#676583')
 hit(nodes.length+1,x+169,368,78,78)
 })
}
function gearPage(msg=''){
 let kit=s.owned.flatMap((arr,k)=>arr.map(i=>[k,i]))
 let options=[['Back',closeUI]]
 ;['Sword','Magic','Armour','Guard'].forEach((t,i)=>options.push([t,()=>{
 if(s.levels[i]>=s.c+1)return gearPage('Next chapter')
 if(s.orbs<10)return gearPage('10 orbs required')
 s.orbs-=10;s.levels[i]++;stats();if(i===2)P.health+=20;cue('rank');save();gearPage(t+' +1')
 }]))
 kit.forEach(([k,i])=>options.push([items[k][i],()=>{s.equip[k]=i;stats();save();cue('equip');gearPage(items[k][i])}]))
 options.push(['Potion',()=>{closeUI();drink()}],['Tonic',()=>{closeUI();drink(true)}])
 openUI('Gear',options,hit=>{
 heading(msg||'Equipment',hit,s.orbs+'    /    10');wallet13(W-78,41);jewel(W/2-49,28,7,'#89f4ef')
 let x=W/2-350
 sprite(s.arron?'n2':'n0',x+91,335,224)
 for(let i=0;i<3;i++){icon(['heart','j','k'][i],x+28+i*60,363,24,gold);words([P.maxHealth,combat.damage,magic.damage][i],x+28+i*60,392,16)}
 ;['j','k','armour','l'].forEach((k,i)=>{
 let px=x+211+i*122
 frame9(px,106,108,83);icon(k,px+42,141,36,gold);icon('plus',px+82,129,19);words(s.levels[i]+1,px+54,172,15)
 hit(1+i,px,102,108,91)
 })
 kit.forEach(([k,i],j)=>{
 let px=x+213+i*78,py=213+95*k
 frame9(px,py,70,78,s.equip[k]===i)
 sprite('relic'+(k*5+i),px+35,py+49,44)
 words(k?(i?s.ap[i]+' AP':'–'):'+'+dmg13[i],px+35,py+61,14)
 hit(5+j,px,py,70,78)
 })
 for(let i=0;i<2;i++){
 let py=213+i*95
 frame9(x+611,py,73,78);icon('h',x+648,py+30,32,i?'#80e3ff':'#ff8185')
 words(i?s.mana:s.potions,x+648,py+61,16)
 hit(5+kit.length+i,x+611,py,73,78)
 }
 })
}


const giver=k=>k===9?R()[5]:'Mara'
function errands(){return [
[['Three riders missed roll call. Their badges will tell us who is still out there.','Torn pennant','Three sets of tracks leave the camp. One rider was carried.'],['The flood stranded two families. I need moonleaf to stop the fever.','Water mark','Fresh leaves grow above the flood line, beside the last bell.']],
[['The wells are filling with roots. Help me plant a barrier around the orchard.','Split husk','The pods split open at the sound of a voice. Carry them in silence.'],['The owls fell quiet last night. Bring a bloom so I can test the pollen.','Pale feather','Purple dust clings to the quill. The nest lies downwind.']],
[['The well was sealed from inside. Find the seals before we lower a rope.','Clay print','A child pressed a thumb into the wet clay. Someone survived.'],['The names have faded off the prison roll. Silver ink will reveal them.','Torn page','In the margin, a guard has drawn a tiny silver bottle.']],
[['My rescue ship lost its rigging. Bring the pins before the wind turns.','Frayed rope','The rope was cut clean through. The spare pins are in the hold.'],['The pilots need slings that will hold in a gale. Find the silk.','Blue thread','The blue thread is still taut. It leads to a sealed bale.']],
[['The children lost their cloaks in the storm. Help me fasten the spares.','Frozen strap','The strap bears the caravan mark. Its cargo has not been looted.'],['The hospice is out of pain relief. Ice lilies can numb a frost burn.','Frost line','The ice is thin above a warm spring. Lilies have taken root.']],
[['The portraits are watching our camp. Find the lenses hidden behind them.','Mirror chip','Each lens reflects one face missing from the archive.'],['The survivors cannot sleep. Ash roses keep the false dreams away.','Grey petal','A black stem casts a white shadow. The roses are real.']],
[['Someone in our colours gave the order to burn the bridge. Find the insignia.','Bent clasp','The crest is reversed. These badges were struck in a stolen mould.'],['The forge has gone cold. One fire opal could warm a whole ward.','Warm coal','The coal glows without smoke. An opal is buried under the slag.']],
[['The nursery bells are silent. We need their tongues to signal the evacuation.','Small ribbon','A nurse tied this ribbon to the box that holds the brass pieces.'],['The children want to lay white roses where the bridge fell. Will you find some?','Garden key','The gardener hid the last flowers beneath the stairs.']]
][s.c]}
function leaveGame(){
 save()
 openUI('Title',[['Stay',pause],['Return to title',title]],hit=>{
 let x=W/2
 rect(0,0,W,H,'#08091bbd')
 bevel(x-180,66,360,312,'#171831',26)
 let a=art.bg20
 if(a?.naturalWidth)C.drawImage(a,a.naturalWidth*.54,0,a.naturalWidth*.46,a.naturalHeight*.54,x-180,91,360,143)
 rect(x-180,91,360,145,blend(91,145,'#18183122','#18183166','#171831'))
 icon('home',x,170,48)
 words('Return to title?',x,215,30,cream,'center','serif')
 icon(stored?'save':'bang',x-78,251,19,stored?'#80f6d4':'#ff848a')
 words(stored?'Journey '+slot+' saved':'Save unavailable',x+12,251,17)
 ;['back','tick'].forEach((k,i)=>{let u=x+(i?65:-65);frame9(u-54,283,108,67,!!i,gold,15);icon(k,u,316,34);hit(i,u-58,278,116,78)})
 })
}
function lines11(t,x,y,width,n=17){
 let line=''
 C.save();C.font='bold '+n+'px sans-serif'
 for(let v of t.split(' ')){
 if(C.measureText(line+' '+v).width>width&&line){words(line,x,y,n,cream,'left');y+=n+5;line=''}
 line+=(line?' ':'')+v
 }
 words(line,x,y,n,cream,'left');C.restore()
}
function journal(){questView(0)}
function questView(k,offer=false,page=0){
 let side=k===9||k===10,log=k===1,got=F()['job'+k],paid=F()['paid'+k],active=s.quests[k],ready=active&&got&&!paid
 let source=k===9?2:5,desc=side?errands()[k-9]:null
 let tabs=[0,...[9,10].filter(j=>s.quests[j]),...(s.log.length?[1]:[])]
 let next=()=>{if(!active){s.quests[k]=1;done('Upper arch  •  '+place(k))}
 else if(ready){F()['paid'+k]=true;s.orbs+=2;s.gold+=15;done('15 gold • 2 orbs')}
 else closeUI()}
 let list=offer?[[!active?'Accept quest':ready?'Claim reward':'Continue',next],['Not now',closeUI]]:[['Close',closeUI],['Conversations',transcript],...tabs.map(j=>[j>1?place(j):j?'Notes':'Story',()=>questView(j)]),['Earlier',()=>questView(1,false,page-1)],['Later',()=>questView(1,false,page+1)]]
 openUI(offer?'Offer':'Quest',list,hit=>{
 let x=W/2-340,y=86,a=x+252,w=402
 rect(0,0,W,H,'#06071bd9')
 function btn(i,b,c,key,hi=false,size=56){frame9(b-size/2,c-27,size,54,hi,gold,11);icon(key,b,c,29);hit(i,b-size/2,c-30,size,60)}
 if(!offer){
 btn(0,52,43,'back');btn(1,W-52,43,'e')
 tabs.forEach((j,i)=>btn(i+2,W/2+(i-(tabs.length-1)/2)*92,43,j===9?'l':j===10?'h':j?'q':'star',k===j,80))
 }else{icon('q',W/2-110,46,27,gold);words(ready?'Reward':paid?'Completed':active?'In progress':'Side quest',W/2,46,26,cream,'center','serif')}
 bevel(x,y,680,337,'#19192f',18)
 let im=art['bg'+(side?R()[1][k]:log?25:R()[1][Math.max(0,Math.min(8,s.node))])]
 C.save();C.beginPath();C.rect(x+5,104,218,301);C.clip()
 if(im?.naturalWidth)C.drawImage(im,x-139,104,515,301)
 rect(x+5,104,218,301,blend(104,301,'#130f2608','#15153122','#14142ffa'))
 if(!log)sprite(side?k===9?'n4':'n7':s.arron?'n2':'n0',x+115,358,208)
 C.restore()
 words(side?giver(k):log?'Chronicle':place(s.node),x+114,378,20,cream,'center','serif',200)
 rect(x+229,104,1,301,'#ebbd7677');jewel(x+229,255,6,gold)
 words(side?place(k):log?'Field notes':chapters[s.c][0],a,128,29,cream,'left','serif',w)
 if(log){
 lines11(s.log[page]||'',a,186,w,19)
 words((page+1)+' / '+s.log.length,a+200,358)
 if(page>0)btn(list.length-2,a+75,358,'a')
 if(page+1<s.log.length)btn(list.length-1,a+325,358,'d')
 return
 }
 if(!side){
 lines11(s.quests.main?tasks[s.c]:s.node<0?'Meet Jalaal in the rose garden, then collect your blade in the armoury.':'Follow the road to '+place(1)+' and look for '+place(11)+'.',a,172,w)
 targets().forEach((t,i)=>{
 let v=242+i*39,ok=s.keys.includes(i)
 icon(ok?'tick':'star',a+14,v,23,ok?'#77efd1':gold);words(t,a+42,v,17,cream,'left')
 })
 rect(a,349,w,1,'#c89e6099');icon('d',a+12,379,20,gold);words(goal(),a+35,380,18,gold,'left','sans-serif',w-35)
 return
 }
 lines11(paid?desc[2]:desc[0],a,168,w,16)
 let num=[0,1,2,3].filter(i=>s.dead.includes(k+'/'+i)).length
 let rows=[['map',place(source)+'  ›  '+place(k),seen(k)],['star',desc[1]+'  •  upper ledge',F()['clue'+k]||got],['j','Sentries   '+num+' / 4',num===4||got],['case',got?'Return to '+giver(k):R()[k-3],paid]]
 rows.forEach(([sym,t,ok],i)=>{let v=230+31*i;icon(ok?'tick':sym,a+11,v,21,ok?'#75e9bc':gold);words(t,a+33,v,16,ok?'#95edcf':cream,'left','sans-serif',w-35)})
 circle(a+9,382,9,gold);words('15',a+37,382);jewel(a+74,382,10,'#79efff');words('2',a+94,382);
 if(offer){if(!active||ready)btn(1,a+246,380,'x',false,78);btn(0,a+350,380,ready?'cup':!active?'tick':'back',true,94)}
 else words(paid?'Complete':ready?'Collect reward':'In progress',a+395,382,17,gold,'right')
 })
 if(offer&&side)writeLine({},paid?desc[2]:desc[0],giver(k))
}
function chooseCache(win){
 const options=[
 ['Under the bridge','Above the flood line','Inside the boats',1],
 ['Upwind','Downwind','In the river',1],
 ['Silver bottle','Clay bowl','Copper jar',0],
 ['Red cord','Cut rope','Taut blue thread',2],
 ['Warm spring','Snow drift','Frozen lake',0],
 ['Black shadow','No shadow','White shadow',2],
 ['Smoking coal','Smokeless coal','Wet ash',1],
 ['Beneath the stairs','On the roof','By the gate',0]
 ][s.c]
 let clue=errands()[1][2],wrong=-1
 openUI('Search',[...options.slice(0,3).map((v,i)=>[v,()=>{if(i===options[3])win();else{wrong=i;cue('shut')}}]),['Back',closeUI]],hit=>{
 let x=W/2
 rect(0,0,W,H,'#07071bd9')
 icon('case',x,75,48,gold)
 words(R()[7],x,133,33,cream,'center','serif')
 words(clue,x,184,18,cream,'center','sans-serif',W-95)
 for(let i=0;i<3;i++){
 let a=x+(i-1)*218
 frame9(a-103,226,206,114,wrong===i,gold,16);icon(wrong===i?'x':'hand',a,265,34)
 words(options[i],a,310,17,cream,'center','sans-serif',186);hit(i,a-103,226,206,114)
 }
 frame9(24,20,62,53);icon('back',55,46,30);hit(3,14,10,82,75)
 })
}

function skills(){grid12(true)}
function refresh(){
 let keys=[...activeTouches.values()];let dir=keys.filter(k=>k==='a'||k==='d').pop()
 input.left=dir==='a';input.right=dir==='d'
 if((input.left&&P.vx>0)||(input.right&&P.vx<0)){P.vx=input.left?-242:242;P.facing=input.left?-1:1}
 if(!keys.includes(sprint))sprint='';if(!keys.includes('w')&&P.vy< -420)P.vy=-420
}
function liftFinger(e){if(activeTouches.delete(e.pointerId))refresh()}
for(let b of ui.querySelectorAll('button')){
 if(['q','m','escape','interact','h'].includes(b.id)){b.onclick=()=>act(b.dataset.k||b.id);continue}
 b.onpointerdown=e=>{
 e.preventDefault();let k=b.dataset.k||b.id
 try{b.setPointerCapture(e.pointerId)}catch{}
 activeTouches.set(e.pointerId,k);refresh();act(k)
 }
 b.onpointermove=e=>{
 let k=activeTouches.get(e.pointerId)
 if(k!=='a'&&k!=='d')return
 let a=$('a').getBoundingClientRect(),d=$('d').getBoundingClientRect()
 let left=dist(e.clientX-a.left-a.width/2)<dist(e.clientX-d.left-d.width/2)
 if(k!==(left?'a':'d')){activeTouches.delete(e.pointerId);activeTouches.set(e.pointerId,left?'a':'d');refresh()}
 }
 b.onlostpointercapture=liftFinger
}
window.addEventListener('pointerup',liftFinger)
window.addEventListener('pointercancel',liftFinger)
document.addEventListener('pointerdown',unlock,{capture:true})
document.addEventListener('keydown',unlock,{capture:true})

window.onkeydown=e=>{
 if(e.repeat)return
 let k=({ArrowLeft:'a',ArrowRight:'d',ArrowUp:'w',' ':'w'})[e.key]||e.key.toLowerCase()
 if(film){e.preventDefault();if(k==='escape')endFilm();if(k==='enter'||k==='w')advance();return}
 if(!panel.hidden){if(k==='enter'&&writer){e.preventDefault();if(!reveal()&&panel.querySelectorAll('button').length===1)panel.querySelector('button').click();return}if(k==='escape')Array.from(panel.querySelectorAll('button')).find(b=>['Back','Resume','Cancel'].includes(b.title||b.textContent))?.click();return}
 activeTouches.set(e.code,k);refresh();act(k)
}
window.onkeyup=e=>{activeTouches.delete(e.code);refresh()}
window.onblur=()=>{stopVoiceOnly();clearKeys();if(slot&&panel.hidden&&!P.dead)pause()}
window.addEventListener('pagehide',save)
window.addEventListener('resize',resize)
function render(){
 if(scene!==null){
 let a=art['bg'+scene]
 rect(0,0,W,H,'#130e25');if(scene!==20&&a?.naturalWidth)C.drawImage(a,0,0,W,H)
 if(scene===20)dawn()
}else drawWorld()
}
function loop(t){
 let dt=clamp((t-lastTime)/1000,0,.033);lastTime=t;focus+=dt
 score();typeStep(dt)
 if(film)cinematic(dt)
 else {tick(dt);if(slot&&panel.hidden&&(auto-=dt)<0&&!P.dead)save();render();screenUI?.()}
 requestAnimationFrame(loop)
}
try{[music,fx,scale]=JSON.parse(localStorage.getItem('historia.preferences'))||[music,fx,scale];document.documentElement.style.setProperty('--size',scale)}catch{}
try{let a=JSON.parse(localStorage.getItem('historia.mix2'));if(a)({music,fx,scale,leftHand,alpha,narrator,letters,ach}=a)}catch{}
try{narrator=localStorage.getItem('historia.voice.enabled')!=='0'}catch{}
let guardAt=-50,trial12=null,lift12=null,fallen12=0,thorns12=0
const tint12=['#ff864c','#83f2ff','#ffdb63','#bf95ff'],names12=['Fire','Ice','Lightning','Dark matter'],gear12=['Sword','Shield','Armour','Blast']
function init12(){
 s.potions=clamp(Math.trunc(s.potions||0),0,3)
 s.boughtHeal??=false
 s.ap??=hp13.map((v,i)=>s.owned[1].includes(i)?v:0)
 if(s.drop?.k===2){if(s.drop.i)s.mana++;else{s.boughtHeal=true;s.potions=Math.min(3,s.potions+1)}delete s.drop}
 
 s.socket??=[-1,-1,-1,-1];s.memory??=[];s.gems??=[0,2,4,6].map(k=>s.c>k||s.c===k&&s.won)
}
function prologue(){
 let i=0,lines=[
 ['Historia','I was nine when Jalaal taught me to ring the palace bell. Twice meant “I’m here.”'],
 ['Jalaal','When the border fell, eight villages rang for help. We heard every one. We reached only three.'],
 ['Historia','He promised he would never be powerless again. The morning he came home, every bell in the valley went quiet.']]
 function show(){
 let start=focus
 let [name,t]=lines[i]
 openUI('Prologue',[['Next',()=>{if(++i===3)closeUI();else show()}],['Skip',closeUI]],hit=>{
 let u=focus-start;sky12();rect(0,291,W,159,'#0b1428');rect(0,289,W,2,gold)
 let a=i?1:clamp(u/2,0,1)
 sprite('n0',W*.39,290,126,true);sprite('j'+(a<1?Math.floor(u*9)%8:0),W*(.84-.26*a),290,137)
 words(name,80,317,21,gold,'left','serif');lines11(t,80,352,W-212,19)
 icon('d',W-61,368,35);hit(0,0,291,W,159);icon('skip',W-43,41,25);hit(1,W-90,0,90,84)
 })
 writeLine({},t,name)
 }
 show()
}
function transcript(){
 let page=Math.max(0,s.memory.length-1)
 openUI('History',[['Back',journal],['Earlier',()=>page=Math.max(0,page-1)],['Later',()=>page=Math.min(s.memory.length-1,page+1)]],hit=>{
 heading('Story so far',hit);let line=s.memory[page]
 if(!line)return
 words('CH. '+(line[0]+1)+'    '+line[1],W/2,132,24,gold)
 lines11(line[2],W/2-265,187,530,19)
 words((page+1)+' / '+s.memory.length,W/2,373,18)
 for(let i=0;i<2;i++){let x=W/2+(i?125:-125);frame9(x-42,343,84,60);icon(i?'d':'a',x,373,27);hit(i+1,x-45,339,90,70)}
 })
}
function charms12(){
 let sel=s.gems.findIndex(Boolean)
 let list=[['Close',closeUI],...names12.map((n,i)=>[n+' • chapter '+(1+2*i),()=>{if(s.gems[i])sel=i}]),...gear12.map((n,i)=>[n,()=>{
 if(sel<0)return
 let old=s.socket[i];s.socket=s.socket.map(x=>x===sel?-1:x);s.socket[i]=old===sel?-1:sel;cue('equip');save()
 }])]
 openUI('Charms',list,hit=>{
 heading('Charms',hit)
 for(let i=0;i<4;i++){
 let x=W/2+(i-1.5)*134
 frame9(x-50,102,100,99,i===sel)
 if(s.gems[i])sprite('gem'+(6*i+Math.floor(focus*8)%6),x,192,82)
 else{icon('lock',x,143,33);words(1+i*2,x,181,16,gold)}
 hit(i+1,x-54,100,108,104)
 frame9(x-50,268,100,85,false,tint12[s.socket[i]]||gold)
 icon(['j','l','armour','k'][i],x,309,46,tint12[s.socket[i]]||cream)
 if(s.socket[i]>=0)sprite('gem'+s.socket[i]*6,x+34,303,36)
 hit(i+5,x-54,260,108,103)
 }
 words(sel<0?'First charm • Chapter 1 boss':names12[sel]+'    ›    '+(gear12[s.socket.indexOf(sel)]||'Choose gear'),W/2,234,21,tint12[sel]||gold)
 if(sel>=0)words(['Burn • counterfire • heat resistance','Frost • freeze attackers • longer recovery','Chain strike • shock • recharge','Life drain • mana return • damage reduction'][sel],W/2,398,17)
 })
}
if(typeof document.createElement==='function'&&document.body){
 let tip=document.createElement('div');document.body.append(tip)
 tip.style.cssText='position:fixed;z-index:99;display:none;pointer-events:none;background:#0a162bea;border-bottom:2px solid #ebc880;padding:7px 15px;border-radius:8px;color:#fff3dc;font:600 max(13px,3.5vh) Arial,sans-serif;transform:translateX(-50%)'
 let id,held,wait
 function cancel(){clearTimeout(wait);tip.style.display='none'}
 document.addEventListener('pointerdown',e=>{
 cancel();held=null;let b=e.target.closest('button');if(!b)return
 let name=({q:'Map • inventory • charms • story',m:'Magic',a:'Left',d:'Right',w:'Jump',j:'Sword',k:'Blast',l:'Shield',escape:'Pause'})[b.id]||b.getAttribute('aria-label')||b.textContent
 id=e.pointerId;wait=setTimeout(()=>{if(!b.isConnected)return;held=b;tip.textContent=name;tip.style.left=clamp(e.clientX,135,innerWidth-135)+'px';tip.style.top=(e.clientY<85?88:e.clientY-67)+'px';tip.style.display='block'},440)
 },true)
 for(let k of ['pointerup','pointercancel'])document.addEventListener(k,e=>{if(e.pointerId===id)cancel()},true)
 document.addEventListener('click',e=>{if(held&&held===e.target.closest('button')){e.preventDefault();e.stopImmediatePropagation();held=null}},true)
 document.addEventListener('contextmenu',e=>e.preventDefault())
}
function grid12(isSkill){
 let options=isSkill?['Sword +4','Blast +7','Health +10']:['Blast','Star lance',...(s.dark?['Eclipse']:[])]
 openUI(isSkill?'Skills':'Magic',[['Back',isSkill?pause:closeUI],...options.map((t,i)=>[t,()=>{
 if(!isSkill){s.spell=i;done(t);return}
 if(!s.points)return
 s.points--;s.skill[i]++;stats();if(i===2)P.health+=10;cue('rank');save();skills()
 }]),...(isSkill?[['Name journey',()=>renameJourney(skills)]]:[])],hit=>{
 heading(isSkill?'Level '+s.rank:'Magic',hit,isSkill?s.xp+' / '+(100+18*s.rank)+' XP':Math.floor(s.mp)+' / 100')
 if(isSkill){icon('star',W/2-22,119,23,gold);words(s.points||0,W/2+10,119,20)}
 options.forEach((t,i)=>{
 let x=W/2+(i-(options.length-1)/2)*170
 frame9(x-74,158,148,158,!isSkill&&s.spell===i,gold,22)
 icon((isSkill?['j','k','heart']:['k','star','music'])[i],x,215,62,isSkill?gold:'#94ddff')
 words(isSkill?s.skill[i]+'    +'+[4,7,10][i]:[26,38,45][i],x,285,21)
 hit(i+1,x-74,158,148,158)
 })
 if(isSkill){icon('person',W/2,378,36);hit(4,W/2-53,340,106,80)}
 })
}

function imbueHit(e,a,k){
 let v=s.socket[k===190?3:0]
 if(v===0){a+=Math.ceil(a*.2);e.burn=1.6;e.scorch=.38}
 if(v===1){e.frost=.56;e.stun=.43}
 if(v===2){
 let other=enemies.find(o=>o!==e&&o.alive&&dist(e.x-o.x)<285)
 if(other){other.health=Math.max(1,other.health-Math.ceil(a*.5));other.flash=.25;other.arc=gameTime+.23}
 else s.mp=Math.min(100,s.mp+4)
 }
 if(v===3)P.health=Math.min(P.maxHealth,P.health+Math.ceil(a*.055))
 e.aura=v;e.glint=gameTime+.29
 return a
}
function react12(part){
 let v=s.socket[part]
 if(v===-1)return 1
 if(gameTime>=thorns12){
 thorns12=gameTime+.64
 if(v===0||v===1)for(let e of enemies)if(e.alive&&dist(e.x-P.x)<190){
 if(!v){e.health=Math.max(1,e.health-(part===1?35:16));e.flash=.26}
 else if(!e.isBoss){e.hurtTimer=1.55;e.state='damage';e.vx=0;e.next=gameTime+2}
 else e.stun=.7
 }
 if(v===2){cool=0;magic.cooldown=0}
 if(v===3)s.mp=Math.min(100,s.mp+16)
 }
 
 return [.83,.9,.92,.66][v]
}
function royalFight(e){
 let t=e.clock,idx=!e.alive?gameTime-fallen12<.72?7:8:e.stun>0?6:t<.19?5:t<.41?4:t<.67?3:Math.floor(gameTime*7)%3
 let x=e.x+56+(idx===4||idx===5?e.facing*26:0)
 sprite('duel'+idx,x,G,[146,146,146,149,149,144,143,115,75][idx],e.facing>0)
 if(idx===4||idx===5){
 C.save();C.translate(x,G-63);C.scale(e.facing,1)
 poly([[3,-8],[110,23],[28,9]],'#c6a7ffba');C.restore()
 }
}
const sets13=['Cloth','Stone','Iron','Steel','Diamond'],metal13=['#fde79e','#d1c6b5','#f1b285','#bbd1ff','#7df9ed']
const unlock13=[0,1,3,5,7],hp13=[0,50,95,155,240],res13=[0,18,26,35,45],dmg13=[0,5,11,18,27]
const price13=[[0,90,185,310,475],[0,110,220,370,560]]
function coin13(x,y,r){
 circle(x,y+1,r+1,'#512e25');circle(x,y,r,'#ffe7a3');circle(x,y,r*.78,'#bf6b24');circle(x,y,r*.6,'#ffbd46')
 poly([[x,y-r*.53],[x+r*.34,y],[x,y+r*.53],[x-r*.34,y]],'#fff1bc')
}
function bottle13(x,y,r,m=false){
 C.save();C.translate(x,y);C.scale(r/30,r/30)
 let col=m?'#65d8fb':'#ff95a6'
 icon('h',0,0,62,'#ffe1a5');icon('h',0,0,54,m?'#1965a0':'#ae2442')
 rect(-9,-23,18,7,'#cf9559');circle(-8,3,3,'#fff6dd')
 rect(-8,6,16,5,col);if(!m)rect(-2.5,.5,5,16,col)
 C.restore()
}
function wallet13(x,y){bevel(x-40,y-14,80,28,'#09182dc9',9);coin13(x-23,y,9);words(s.gold,x+10,y+1,16,gold,'center','sans-serif',46)}
function armour13(amount){
 let i=s.equip[1];if(!i)return amount
 let absorbed=Math.min(s.ap[i],Math.max(1,Math.round(amount*res13[i]/100)))
 s.ap[i]-=absorbed
 if(s.ap[i]===0){
 s.owned[1]=s.owned[1].filter(v=>v!==i);s.equip[1]=0
 stats();cue('shatter');toast(sets13[i]+' armour broke')
 }else if(s.ap[i]<=hp13[i]*.2&&s.ap[i]+absorbed>hp13[i]*.2)toast('Armour low')
 save();return Math.max(0,amount-absorbed)
}
function meter13(){
 let i=s.equip[1],y=76,w=Math.min(189,W*.211)
 if(!i)return
 let fill=s.ap[i]/hp13[i],col=fill<.21?'#ff836a':metal13[i]
 bevel(81,y-10,w,21,'#0d1729',7)
 bevel(85,y-7,(w-8)*fill,15,blend(y-7,15,col,'#4d6689'),Math.min(4,fill*50))
 icon('armour',81,y,25,col)
 rect(86,y-7,w-10,15,'#10122644');words(s.ap[i]+' / '+hp13[i]+' AP',82+w/2,y,14,'white')
}
function store12(j,msg=''){
 let forge=j==='forge',goods=[]
 if(forge)for(let k=0;k<2;k++)for(let i=1;i<5;i++)goods.push([k,i,price13[k][i],items[k][i]])
 goods.push([2,0,22,'Healing potion'])
 if(!forge)goods.push([2,1,32,'Mana tonic'])
 function buy(k,i,c,name){
 let report=t=>store12(j,t)
 if(k<2){
 if(s.c+1<unlock13[i])return report('Chapter '+unlock13[i])
 if(s.owned[k].includes(i))return report('Already owned')
 if(s.drop)return report('Collect at '+place(s.drop.node))
 }else if(!i&&s.potions>=3)return report('3 / 3 potions')
 if(s.gold<c)return report('Need '+(c-s.gold)+' more gold')
 s.gold-=c
 if(k===2){
 if(i)s.mana++
 else{s.potions++;s.boughtHeal=true}
 cue('treasure');save();return report(name+'  +1')
 }
 s.drop={k,i,name,node:s.node,x:P.x<600?827:323};cue('treasure');done(name+'   '+(P.x<600?'→':'←'))
 }
 openUI('Shop',[['Back',closeUI],...goods.map(([k,i,c,name])=>[name,()=>buy(k,i,c,name)])],hit=>{
 heading(msg||place(s.node),hit,'');wallet13(W-74,47)
 let x=W/2
 goods.forEach(([k,i,c,name],n)=>{
 let supply=k===2
 let cx=supply?forge?x+295:x+(i?99:-99):x-295+(i-1)*146,cy=supply?251:159+180*k
 let owns=!supply&&s.owned[k].includes(i),lock=!supply&&s.c+1<unlock13[i],full=supply&&!i&&s.potions>=3
 let w=supply&&!forge?168:136
 frame9(cx-w/2,cy-74,w,166,false,lock?'#72798c':supply?'#ffc489':metal13[i],15)
 words(supply?i?'Mana':'Healing':sets13[i],cx,cy-53,17,lock?mist:cream,'center','serif')
 if(supply)bottle13(cx,cy-8,38,i)
 else{C.save();if(lock)C.globalAlpha=.44;sprite('relic'+(k*5+i),cx,cy+27,72);C.restore()}
 if(lock){icon('lock',cx+41,cy-19,21,mist);words('Ch. '+unlock13[i],cx,cy+36,15,mist)}
 else if(supply)words(i?'100 MP':'+45 HP',cx,cy+36,16)
 else words(k?(owns?s.ap[i]:hp13[i])+' AP  ·  '+res13[i]+'%':'+'+dmg13[i]+' DMG',cx,cy+36,14,metal13[i])
 rect(cx-w/2+12,cy+50,w-24,1,'#ffde984d')
 if(owns)icon('tick',cx,cy+70,24,'#8af3cd')
 else if(full)words('3 / 3',cx,cy+70,18,'#99ffdc')
 else{coin13(cx-21,cy+70,9);words(c,cx+9,cy+70,19,lock?mist:s.gold>=c?cream:'#ff9989')}
 if(supply&&!full){words(i?s.mana:s.potions+' / 3',cx,cy+117,17)}
 hit(n+1,cx-w/2,cy-74,w,166)
 })
 })
}
function award13(x,y,amount){
 s.gold+=amount
 lootDrops.push({x,y,amount,t:0})
}
function coins13(){
 for(let d of lootDrops){
 let t=d.t
 for(let i=0;i<Math.min(d.amount,4);i++){
 let u=Math.min(1,t*1.48),x=d.x+Math.sin(i*5+2)*u*31,y=d.y-Math.sin(u*Math.PI)*(36+9*i)
 C.save();C.globalAlpha=ease((1.26-t)*3);C.translate(x,y);C.scale(.35+.65*Math.abs(Math.cos(t*9+i)),1);coin13(0,0,8);C.restore()
 }
 words('+'+d.amount,d.x,d.y-54-t*37,17,gold)
 }
}

function pickup12(){
 let d=s.drop
 if(!d||d.node!==s.node||dist(P.x+17-d.x)>39||!P.grounded)return
 grant(d.k,d.i);if(d.k===1)s.ap[d.i]=hp13[d.i];s.equip[d.k]=d.i;stats()
 lift12={...d,time:gameTime};delete s.drop;cue('equip');save()
}
function drawGear12(){
 let x=P.x+17,y=P.y+19,dir=P.facing,t=gameTime
 function aura(i,x,y,k=-1){
 if(i<0)return
 lightAt(x,y,26,tint12[i])
 if(k>=0){let h=[104,78,86,79][k];C.save();C.globalAlpha=k===2?.55:.85;C.translate(x,y);if(k===0)C.rotate(-.5*dir);sprite('aura'+(24*i+6*k+Math.floor(t*13)%6),0,h/2,h,dir<0);C.restore();return}
 for(let j=0;j<6;j++){
 let u=t*5+j*1.047
 jewel(x+Math.sin(u)*15,y+Math.cos(u*2)*11,2.5,tint12[i])
 }}
 aura(s.socket[2],x,y,2)
 if(combat.attacking)aura(s.socket[0],x+56*dir,y,0)
 for(let b of magic.projectiles)aura(s.socket[3],b.x,b.y,3)
 for(let e of enemies){if(e.arc>t)lightAt(e.x,e.y,58,'#ffea76');if(e.glint>t)aura(e.aura,e.x+20,e.y+18)}
 if(shield>0){
 let u=ease(Math.min(shield,t-guardAt)*6),v=s.socket[1],cx=x+dir*(14+15*u),cy=y+9-11*u
 C.save();C.translate(cx,cy);C.rotate(dir*(1-u)*.75)
 sprite('guard'+((v<0?4:v)*6+Math.floor(u*5)),0,31,63,dir<0);C.restore()
 aura(v,cx,cy,1)
 }
 let d=s.drop
 if(d?.node===s.node){
 lightAt(d.x,G-28,52,'#ffdd99');if(d.k<2)sprite('relic'+(d.k*5+d.i),d.x,G-6+4*Math.sin(t*5),58);else icon('h',d.x,G-28,46,gold)
 }
 if(lift12&&t-lift12.time<1.32){
 let v=ease((t-lift12.time)*3),cx=x+dir*(30-22*v),cy=y-12-42*v
 C.beginPath();C.moveTo(x+6*dir,y-14);C.lineTo(cx,cy+9);C.lineWidth=8;C.strokeStyle='#aa7953';C.stroke()
 lightAt(cx,cy-16,55,'#ffdfaa');if(lift12.k<2)sprite('relic'+(lift12.k*5+lift12.i),cx,cy+12,64);else icon('h',cx,cy-14,50)
 }
}
function portal12(x,y){
 C.save();C.translate(x,y)
 C.beginPath();C.arc(0,-66,41,Math.PI,0);C.lineTo(41,0);C.lineTo(-41,0);C.fillStyle=blend(-108,108,'#071121','#112f40','#33747c');C.fill()
 for(let i=0;i<11;i++){
 C.save();C.translate(0,-66);C.rotate(Math.PI*(i+.5)/11)
 poly([[38,-5],[60,-8],[60,8],[38,5]],blend(-8,16,'#adaca3','#5d6373','#293244'));C.restore()
 }
 for(let sign of [-1,1])for(let j=0;j<4;j++)rect(sign*49-11,-66+j*17,22,16,blend(-66+j*17,16,'#a2a5a3','#495466'))
 rect(-65,-5,130,7,'#78858d')
 lightAt(0,-53,61,'#489aa5')
 for(let i=0;i<8;i++)jewel(Math.sin(focus+i*4)*30,-10-(i*21+focus*29)%82,2,'#97ffef')
 jewel(0,-115,8,'#86efdf')
 C.restore()
}
const scenery12={}
function valley12(){
 let image=art['bg'+bg]
 let out=[1,2,4,5,12,14,13,8].includes(bg)
 let tint=bg===5?'#718fa4':bg===7?'#784847':out?'#527781':'#423e59'
 rect(0,0,W,H,tint)
 if(image?.naturalWidth){
 let a=scenery12[bg]
 if(!a){
 if(typeof document.createElement('canvas').getContext==='function'){
 a=document.createElement('canvas');a.width=490;a.height=250
 let c=a.getContext('2d');c.filter='saturate(53%) blur(1.1px)';c.drawImage(image,-5,-5,500,260)
 }else a=image
 scenery12[bg]=a
 }
 let w=Math.max(W,980)
 C.save();C.globalAlpha=.67
 for(let i=0;i<3;i++){C.save();C.translate(i*w-(cameraX*.14)%(2*w)+(i%2?w:0),-cy*.15);if(i%2)C.scale(-1,1);C.drawImage(a,0,-65,w,Math.max(510,w*.44));C.restore()}
 C.restore()
 }
 rect(0,0,W,H,blend(0,H,'#101b35a6','#23344905','#101f34a1'))
 if(out)for(let i=0;i<2;i++){
 let pts=[[0,H]]
 for(let j=0;j<=W+15;j+=15)pts.push([j,265+i*42+22*Math.sin((j+cameraX*(.24+i*.12))*.009+i)-cy*.28])
 pts.push([W,H]);poly(pts,i?'#18304466':'#56758536')
 }
 for(let i=0;i<5;i++){
 let x=i*469-((cameraX*.53+80)%469),y=G-cy*.55
 C.save();C.globalAlpha=.38
 if(!out){
 rect(x-17,0,34,y,blend(0,y,'#172036','#2d2c40'))
 for(let j=0;j<4;j++)rect(x-25+j*2,y-12*j,50-j*4,10,'#191c2b')
 }else{poly([[x-35,y],[x-9,y-60],[x+7,-2],[x+36,-2],[x+12,y-49],[x+38,y]],'#152738');for(let j=0;j<4;j++)circle(x-80+j*45,j%2*23,58,'#1c3441')}
 C.restore()
 }
}

// Each chapter has four authored crossings. Mode, plate order or switch mask,
// hazard type, patrol speed, and the intervals between platforms.
const routes12=[
 [[0,'12',0,1,[74,151]],[1,'213',1,1,[0,0,0]],[2,'315264',2,1,[]],[3,'123',3,1,[75,120,84]]],
 [[4,'231',4,1,[0,79,0]],[5,'132',3,2,[80,110,95]],[6,'21',0,2,[0,0]],[7,'101',5,1,[]]],
 [[2,'263145',6,1,[]],[0,'213',7,1,[88,113,156]],[7,'0110',1,2,[]],[1,'3121',5,2,[0,95,0]]],
 [[3,'1234',2,2,[80,148,92,138]],[6,'132',4,2,[0,0,0]],[4,'3123',6,2,[70,0,99]],[5,'2131',7,2,[89,133,75]]],
 [[0,'312',5,3,[83,142,104]],[3,'12345',0,3,[72,132,90,150,96]],[1,'1324',7,3,[0,0,82,0]],[7,'11001',6,3,[]]],
 [[6,'3212',3,3,[0,0,0]],[2,'461352',1,3,[]],[5,'23142',2,3,[82,125,96,108]],[4,'2413',4,3,[82,0,74,0]]],
 [[7,'10011',7,4,[]],[4,'32413',5,4,[0,98,0,76]],[3,'123456',4,4,[72,125,99,147,86,130]],[6,'2314',2,4,[0,0,0,0]]],
 [[5,'31425',1,4,[90,140,88,120,82]],[1,'42134',6,4,[0,91,0,104]],[0,'2413',3,4,[75,150,92,158]],[2,'536142',0,4,[]]]
]
const games12=['Collect moving keys','Blast the plates','Enter the six tunnels','Ride the bridge','Strike the bells','Land on the pads','Guard at the seals','Match the lamps']
function crossing12(n,start){
 let i=[2,5,6,7].indexOf(n)
 if(i<0)return start
 let [kind,order,trap,level,heights]=routes12[s.c][i],count=kind===7?order.length:Math.max(...order)
 let base=start+1080,dx=kind===3?236:kind===2?172:194
 let end=base+(count-1)*dx+310,flag='way'+n
 world.width=end+145
 let a=trial12={kind,order,trap,level,start,base,end,flag,seq:'',pts:[],mask:Array(count).fill(0),last:-1,clock:0,done:!!F()[flag],danger:[]}
 for(let j=0;j<count;j++){
 let x=base+j*dx,h=heights[j]||0,p={x,h,origin:x}
 if(h>0)p.tile=ledge(x,h,kind===3?139:131,kind===0||kind===3?18+2*level:0)
 if(kind===2||kind===7){
 obj(x,kind===2?'Tunnel '+(j+1):'Lamp '+(j+1),()=>trialInput(j),0,'','switch12')
 }
 a.pts.push(p)
 }
 return end
}
function trialInput(j){
 let a=trial12
 if(!a||a.done)return
 if(a.kind===7){
 for(let i of [j,j+1])if(i<a.mask.length)a.mask[i]^=1
 a.seq=a.mask.join('')
 }else if(+a.order[a.seq.length]===j+1){
 a.seq+=j+1
 if(a.kind===2){
 P.x=a.base-144;P.y=G-58;P.vx=0;clearKeys();black=.28;cue('hinge')
 }
 }else{a.seq='';cue('shut');toast('Sequence reset');return}
 cue('bell')
 if(a.seq===a.order){
 a.done=F()[a.flag]=true;s.mp=100;toast('Passage open');cue('gate');save()
 }
}
function trap12(a){
 let {level:l,trap:k,start:x,clock:t}=a
 let p=t%(3.6-.15*l),v=[],h=(x,y,w,r,c=0)=>v.push({x,y,w,r,c})
 let phase=t*(1+l*.09)
 if(k===0){
 let u=t%3;h(x+795,G-30,22,23,2)
 if(u<2.55)h(x+764-u*284,G-27,15,12,1)
 if(l>2&&u>.39&&u<2.94)h(x+764-(u-.39)*284,G-27,15,12,1)
 }else if(k===1){
 for(let i=0;i<3;i++){let u=(p+i*.54)%(3.6-.15*l);h(x+188+i*210,G-19,45,19,u<1.05?0:2)}
 }else if(k===2){
 for(let i=0;i<2;i++){let u=(phase+i*1.65)%3.3;h(x+230+i*320,G-270+230*ease((u-1.5)*3)*ease((2.8-u)*2),49,42,3)}
 }else if(k===3){
 for(let i=0;i<2;i++)h(x+212+i*335+91*Math.sin(phase*2+i),G-22,22,22,4)
 }else if(k===4){
 for(let i=0;i<3;i++)h(x+170+i*198,G-65,19,65,(phase+i*.83)%3<.94?0:2)
 }else if(k===5){
 for(let i=0;i<3;i++){let u=(phase*.58+i*.39)%2;h(x+177+i*220,G-302+u*270,13,33,u<1.2?1:2)}
 }else if(k===6){
 for(let i=0;i<2;i++){let u=Math.sin(phase*1.65+i*2)*.68;h(x+241+i*343+241*Math.sin(u),G-265+241*Math.cos(u),24,24,5)}
 }else{
 let u=t%3
 for(let i=0;i<2;i++)h(x+(i?710:130),G-13,24,14,2)
 if(u<1.87)h(x+130+u*310,G-27-Math.abs(Math.sin(u*5))*75,18,18,1)
 if(u>1.5)h(x+710-(u-1.5)*310,G-30,15,15,1)
 }
 return v
}
function tickTrial(dt){
 let a=trial12;if(!a)return
 a.clock+=dt
 let px=P.x+17
 a.danger=trap12(a)
 if(!a.done){
 for(let z of a.danger)if(z.c!==2&&dist(px-z.x)<z.w+12&&dist(P.y+31-z.y)<z.r+24)takeDamage(8+s.c)
 if(px>a.end-124){P.x=a.end-141;P.vx=0}
 }
 let touch=-1
 a.pts.forEach((p,i)=>{
 if(p.tile){
 let t=p.tile
 if(a.kind===3||a.kind===0){
 let x=p.origin+Math.sin(gameTime*(1+.13*a.level)+i*1.7)*(a.kind===3?38:28)
 if(ride===t)P.x+=x-p.x
 t.x=x-t.w/2;p.x=x
 }
 p.h=G-t.y
 }
 if(a.done)return
 let dx=dist(px-p.x),dy=dist(P.y+58-G+p.h)
 if(a.kind===1){
 for(let b of magic.projectiles)if(!b.plate&&dist(b.x-p.x)<31&&dist(b.y-G+p.h+31)<29){b.plate=true;b.life=0;trialInput(i);s.mp=Math.min(100,s.mp+26);magic.cooldown=.45}
 }
 if(a.kind===4&&combat.attacking&&!a.struck&&dx<94&&dy<51&&(p.x-px)*P.facing>0){a.struck=true;trialInput(i)}
 if(a.kind===6&&shield>0&&dx<48&&a.guard!==guardAt){a.guard=guardAt;trialInput(i);cool=.6}
 if(ride&&ride===p.tile&&P.grounded&&[0,3,5].includes(a.kind))touch=i
 })
 if(!combat.attacking)a.struck=false
 if(!a.done&&touch>=0&&touch!==a.last){
 if((a.kind===5&&!a.seq.includes(String(touch+1)))||+a.order[a.seq.length]===touch+1)trialInput(touch)
 }
 a.last=touch
 if(!a.done&&a.kind===3&&P.grounded&&!ride&&px>a.base-98&&px<a.end-155){
 P.x=a.base-224;P.vx=0;a.seq='';black=.18;cue('shut')
 }
}
function paintTrial(){
 let a=trial12;if(!a||a.done||P.x<a.start-W)return
 for(let z of a.danger){
 let {x,y,w,r,c}=z
 if(c===2){
 rect(x-w,G-8,w*2,8,'#d37e3e')
 if(a.trap===0||a.trap===7){rect(x-w,y-r,w*2,r*2,'#544251');rect(x-w,y-r+6,w*2,6,'#ff8639');lightAt(x,y,28,'#ff7631')}
 }else if(c===1){lightAt(x,y,36,'#ff582e');jewel(x,y,16,'#ff9634');jewel(x,y,8,'#fff7a1')}
 else if(c===3){rect(x-w,-70,w*2,y+70+r,'#323343');rect(x-w,y+r-9,w*2,9,'#e79856');rect(x-w,G-4,w*2,4,'#fc6951')}
 else if(c===4||c===5){
 if(c===5){let origin=a.start+(x<a.start+412?241:584);C.beginPath();C.moveTo(origin,G-265);C.lineTo(x,y);C.strokeStyle='#a48063';C.lineWidth=5;C.stroke()}
 for(let i=0;i<10;i++){let u=i*.628+gameTime*3;jewel(x+Math.cos(u)*w,y+Math.sin(u)*w,7,'#ffb273')}
 circle(x,y,w,'#503a46');circle(x,y,8,'#ffd398')
 }else for(let i=x-w;i<x+w;i+=14)poly([[i,G],[i+8,y-r],[i+14,G]],'#ff8057')
 }
 if(a.kind===3){
 rect(a.base-98,G,a.end-a.base-57,115,blend(G,115,'#070b17','#161e35'))
 for(let j=a.base-90;j<a.end-175;j+=41){let u=G+52+Math.sin(focus*3+j)*6;poly([[j-13,u+23],[j,u],[j+14,u+23]],'#82464b')}
 }
 for(let [i,p] of a.pts.entries()){
 let x=p.x,y=G-p.h,active=a.kind===7?a.mask[i]:a.seq.includes(i+1)
 if(a.kind===2)portal12(x,y)
 let z=active?'#68ffd4':gold
 if(a.kind===0){circle(x-7,y-30,10,z);circle(x-7,y-30,5,ink);rect(x,y-33,21,6,z);rect(x+14,y-33,5,13,z)}
 else if(a.kind!==2){bevel(x-24,y-52,48,51,'#1b253c',10);icon(['','k','','w','j','w','l','star'][a.kind],x,y-27,32,z)}
 circle(x,y-74,15,'#18243a');words(i+1,x,y-74,18,z)
 }
 rect(a.end-111,G-244,31,244,'#363447');for(let j=0;j<8;j++)rect(a.end-115,G-31*j-5,39,5,'#ccb68c')
}
function hint12(){
 let a=trial12
 if(!a||a.done||P.x<a.base-484)return
 let y=113
 bevel(W/2-193,y-18,386,59,'#071429db',13)
 words(games12[a.kind]+(a.kind===7?'  •  toggles next too':''),W/2,y,16,cream)
 ;[...a.order].forEach((j,i)=>{let x=W/2+(i-(a.order.length-1)*.5)*42
 if(a.kind===7)icon('star',x,y+24,19,j==='1'?gold:'#566179')
 else words(j,x,y+24,18,i<a.seq.length?'#7effcb':i===a.seq.length?gold:mist)
 })
}

resize();title();requestAnimationFrame(loop)


function appBack(){
 if(panel.hidden){ if(slot&&!P.dead)pause();return 'paused' }
 if(!slot&&panel.dataset.screen==='Home')return 'exit'
 const btn=Array.from(panel.querySelectorAll('button')).find(b=>['Back','Resume','Cancel','Close','Not now','Stay'].includes(b.title||b.textContent))
 if(btn)btn.click()
 else if(!slot)title()
 return 'handled'
}
function appSleep(){
 stopVoiceOnly();clearKeys()
 if(slot&&panel.hidden&&!P.dead)pause()
 if(slot)save()
 if(sound&&sound.state==='running')sound.suspend().catch(()=>{})
}
function appWake(){
 if(sound&&sound.state==='suspended')sound.resume().catch(()=>{})
 resize()
}
document.addEventListener('visibilitychange',()=>document.hidden?appSleep():appWake())
