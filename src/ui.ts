import { CHARACTERS } from "./simulation";
import { ultimateFor } from "./ultimates";
import { MODE_DESCRIPTIONS } from "./game-copy";
import { MAPS } from "./maps";

const coil = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M29 11C12-1 1 25 16 30c13 5 23-11 12-17-8-4-15 8-7 11" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><circle cx="29" cy="11" r="3" fill="currentColor"/></svg>`;
const brand = `<div class="brand">${coil}<span>anime<span class="brand-coil">coil</span><small id="brand-arena-tag" class="brand-arena-tag"><span class="brand-version">2.0 · </span><span class="brand-arena-shibuya">NEO-SHIBUYA</span><span class="brand-arena-shrine">CRIMSON TORII</span></small></span></div>`;
const settingsIcon = `<svg class="settings-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 2h4l.5 2.2 1.7.7 1.9-1.2 2.8 2.8-1.2 1.9.7 1.7L22 10v4l-2.2.5-.7 1.7 1.2 1.9-2.8 2.8-1.9-1.2-1.7.7L14 22h-4l-.5-2.2-1.7-.7-1.9 1.2-2.8-2.8 1.2-1.9-.7-1.7L2 14v-4l2.2-.5.7-1.7-1.2-1.9 2.8-2.8 1.9 1.2 1.7-.7L10 2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const emblemSmall = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M17.5 6.5C7 0 1 15 9.5 18c7.5 2.8 13.5-6.5 7-10-4.8-2.4-8.8 4.8-4 6.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="17.5" cy="6.5" r="2" fill="currentColor"/></svg>`;
const tools = `<button class="icon-button challenges-open" aria-label="Challenges and cosmetics" title="Challenges and cosmetics">✦</button><button class="icon-button help-open" aria-label="How to play" title="How to play">?</button><button class="icon-button settings-open" aria-label="Settings" title="Settings">${settingsIcon}</button>`;

function fallbackBadgeDataUri(color: string, symbol: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#121623"/><circle cx="80" cy="56" r="46" fill="${color}" fill-opacity="0.18"/><path d="M108 32C64 8 38 74 74 86c30 10 52-26 26-40-18-9-34 18-16 26" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"/><text x="80" y="70" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="38" fill="#f4efe2" fill-opacity="0.88">${symbol}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const spiritImpactSvg = `<svg class="impact-yutapon-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="500" fill="#060c1a"/>
  <g fill="#e9fbff">
    <rect x="332" y="0" width="136" height="500"/>
    <polygon points="400,260 0,70 0,120"/><polygon points="400,260 800,70 800,120"/>
    <polygon points="400,260 0,340 0,395"/><polygon points="400,260 800,340 800,395"/>
    <polygon points="400,260 150,0 210,0"/><polygon points="400,260 590,0 650,0"/>
  </g>
  <g fill="none" stroke="#30d4ff" stroke-width="10">
    <polygon points="400,68 552,158 552,342 400,432 248,342 248,158"/>
    <polygon points="400,118 508,184 508,316 400,382 292,316 292,184"/>
  </g>
  <g fill="#30d4ff">
    <polygon points="118,210 185,180 165,248 106,242"/><polygon points="622,190 704,166 688,244 612,232"/>
    <polygon points="178,358 242,326 232,398 164,394"/><polygon points="562,336 644,368 594,412 548,376"/>
  </g>
  <circle cx="400" cy="252" r="92" fill="#ffffff"/>
</svg>`;

const skybreakerImpactSvg = `<svg class="impact-yutapon-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="500" fill="#fffaf0"/>
  <g fill="#0c0a12">
    <polygon points="400,255 0,0 92,0"/><polygon points="400,255 182,0 245,0"/><polygon points="400,255 340,0 382,0"/>
    <polygon points="400,255 462,0 518,0"/><polygon points="400,255 628,0 715,0"/><polygon points="400,255 800,90 800,170"/>
    <polygon points="400,255 800,295 800,375"/><polygon points="400,255 710,500 618,500"/><polygon points="400,255 495,500 432,500"/>
    <polygon points="400,255 296,500 225,500"/><polygon points="400,255 108,500 18,500"/><polygon points="400,255 0,340 0,262"/>
    <polygon points="400,255 0,152 0,88"/>
  </g>
  <path d="M210,330 C160,290 165,210 230,195 C235,125 315,96 372,136 C418,86 522,102 542,174 C612,182 642,262 588,314 C610,378 525,425 464,386 C420,432 332,424 304,376 C242,402 186,374 210,330 Z" fill="#e12438" stroke="#0c0a12" stroke-width="14"/>
  <path class="skybreaker-ink-fist" d="M286,216 L328,162 L374,174 L416,154 L468,176 L508,218 L484,322 L396,354 L310,322 Z" fill="#fffaf0" stroke="#0c0a12" stroke-width="12"/>
  <path d="M332,174 L336,246 M382,168 L384,250 M434,170 L432,248" stroke="#0c0a12" stroke-width="11" stroke-linecap="round"/>
</svg>`;

const purpleImpactSvg = `<svg class="impact-yutapon-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="500" fill="#06020e"/>
  <g fill="none" stroke="#c85cff" stroke-width="6">
    <path d="M0,410 L215,310 L352,268 L446,232 L612,175 L800,72"/>
    <path d="M72,500 L270,350 L400,250 L542,148 L724,0"/>
    <path d="M0,185 L224,225 L400,250 L590,278 L800,324"/>
  </g>
  <polygon points="0,445 312,286 400,250 492,214 800,40 800,115 496,256 400,282 302,318 0,486" fill="#ff388c"/>
  <circle class="purple-ink-cavity" cx="400" cy="250" r="118" fill="#04010a" stroke="#f7d6ff" stroke-width="14"/>
  <circle cx="400" cy="250" r="82" fill="#04010a" stroke="#9b42ff" stroke-width="8" stroke-dasharray="28 14"/>
  <g fill="#f7d6ff">
    <polygon points="150,126 218,98 188,166"/><polygon points="614,330 694,296 668,382"/>
    <polygon points="564,84 624,54 612,124"/><polygon points="166,356 238,342 204,412"/>
  </g>
</svg>`;

const foxImpactSvg = `<svg class="fox-yutapon-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="500" fill="#faf8f3"/>
  <g fill="#0c0d14">
    <polygon points="400,250 0,0 70,0"/><polygon points="400,250 140,0 185,0"/><polygon points="400,250 265,0 295,0"/>
    <polygon points="400,250 510,0 545,0"/><polygon points="400,250 635,0 695,0"/><polygon points="400,250 800,35 800,95"/>
    <polygon points="400,250 800,190 800,235"/><polygon points="400,250 800,340 800,410"/><polygon points="400,250 740,500 660,500"/>
    <polygon points="400,250 530,500 480,500"/><polygon points="400,250 320,500 265,500"/><polygon points="400,250 120,500 30,500"/>
    <polygon points="400,250 0,385 0,315"/><polygon points="400,250 0,210 0,145"/>
    <polygon points="56,318 142,276 176,368 84,412"/><polygon points="622,92 695,62 728,134 654,158"/>
    <polygon points="642,334 736,304 756,374 662,396"/><polygon points="168,66 232,48 246,104 182,118"/>
  </g>
  <g fill="#e62b16">
    <path d="M510 175 C615 98, 705 78, 795 104 C710 148, 635 192, 540 232 Z"/>
    <path d="M520 228 C635 186, 725 192, 800 232 C708 248, 622 268, 526 276 Z"/>
    <path d="M498 282 C618 286, 705 325, 782 384 C684 358, 595 344, 492 322 Z"/>
    <path d="M235 208 L292 142 L346 112 L428 66 L418 144 L518 98 L472 184 L558 186 L496 246 L544 276 L454 306 L488 378 L368 352 L322 418 L286 336 L220 330 L264 268 L184 248 Z"/>
  </g>
  <g fill="#faf8f3">
    <polygon points="338,184 388,164 374,204"/>
    <polygon points="244,242 356,214 398,256 364,334 316,326 302,274 252,276"/>
    <polygon points="266,246 284,268 298,238"/><polygon points="312,232 328,258 344,224"/>
    <polygon points="282,292 300,276 312,306"/><polygon points="326,304 342,282 354,316"/>
  </g>
</svg>`;
export const ui = `
<canvas id="world" aria-label="Snake arena"></canvas>
<canvas id="boost-speed-lines" aria-hidden="true"></canvas>
<div id="kill-stamps" aria-hidden="true"></div>
<div id="skill-visual" hidden role="status" aria-live="polite"><strong id="skill-japanese" lang="ja"></strong><span id="skill-label" lang="ja"></span></div>
<div id="cinematic" hidden aria-live="polite"><div class="cinema-dim"></div><div class="spirit-impact-art" aria-hidden="true">${spiritImpactSvg}</div><div class="fox-impact-art" aria-hidden="true">${foxImpactSvg}</div><div class="purple-impact-art" aria-hidden="true">${purpleImpactSvg}</div><div class="skybreaker-impact-art" aria-hidden="true">${skybreakerImpactSvg}</div><div class="cinema-top"></div><div class="purple-flare"></div><div class="cinema-title"><div class="cinema-title-frame" aria-hidden="true"></div><small id="cinema-stage"></small><strong id="cinema-name">Hollow Purple</strong><span id="cinema-caption" lang="ja"></span></div><div class="cinema-bottom"></div></div>
<main id="menu"><header class="topbar">${brand}<nav aria-label="Game tools">${tools}</nav></header>
<section class="menu-content">
  <section id="lobby-showcase" class="lobby-showcase" aria-label="Selected fighter">
    <div class="fighter-art" aria-hidden="true"></div>
    <div id="fighter-kanji" class="fighter-kanji-bg" aria-hidden="true">火</div>
    <div id="map-shibuya" class="venue" aria-label="Arena: Shibuya"><span class="location-mark" aria-hidden="true">◎</span> <span id="venue-name">Shibuya After Dark</span></div>
    <button id="model-toggle" class="model-toggle" aria-pressed="true" hidden>3D stage</button>
    <div class="fighter-caption"><span id="fighter-role">Speed boost</span><h2 id="hero-name">Kitsu</h2>
      <div id="fighter-tags" class="fighter-tags" aria-label="Fighter traits"><span>AGILE</span><span>SPIRIT</span><span>RUSH</span></div>
      <button class="character-open move-details" aria-haspopup="dialog" aria-controls="character-dialog"><span id="signature-move">Fox Rush</span><span aria-hidden="true">ⓘ</span></button></div>
    <section id="skin-preview-controls" class="skin-preview-controls" aria-label="Snake skin preview" hidden><strong id="skin-preview-name"></strong><p id="skin-preview-detail" aria-live="polite"></p><div><button id="skin-preview-back" class="secondary-button">Back to skins</button><button id="skin-preview-equip" class="secondary-button">Equip skin</button></div></section>
  </section>
  <div class="selection-panel">
    <aside class="roster-panel" aria-labelledby="roster-title"><h1 id="roster-title">Choose your fighter<span>.</span></h1>
      <div class="characters" role="group" aria-label="Choose a character">${CHARACTERS.map((c,i) => `<button class="character" data-character="${c.id}" aria-label="Select ${c.name}" aria-pressed="${i===0}" style="--tile:${c.color}"><img id="portrait-${c.id}" src="${fallbackBadgeDataUri(c.color, c.symbol)}" alt=""><span class="character-symbol" aria-hidden="true">${c.symbol}</span><span class="character-name">${c.name}</span><span class="selected-mark" aria-hidden="true">✓</span></button>`).join('')}</div>
    </aside>
    <section class="arena-picker-wrap" aria-labelledby="arena-heading">
      <div class="section-label"><h3 id="arena-heading">Arena</h3></div>
      <div class="arena-picker" role="group" aria-label="Select arena">${MAPS.map((m, i) => `<button class="arena-choice" data-arena="${m.id}" aria-pressed="${i===0}"><strong>${m.shortName}</strong><small>${m.inspiration}</small></button>`).join('')}</div>
    </section>
    <section class="match-options" aria-labelledby="mode-heading"><div class="section-label"><h3 id="mode-heading">Match mode</h3></div>
      <div class="mode-picker" role="group" aria-label="Match mode"><button class="mode-choice" data-mode="endless" aria-pressed="true">Endless</button><button class="mode-choice" data-mode="sprint" aria-pressed="false">3-Min Sprint</button><button class="mode-choice" data-mode="bounty" aria-pressed="false">Bounty Hunt</button></div>
      <p id="mode-description" class="mode-description">No time limit · Respawns</p>
      <div class="best"><span id="best-label">Personal best</span><b id="best-score">0</b></div>
    </section>
    <button id="play" class="play-button">Enter arena</button><button id="lobby-practice" class="practice-link">Guided practice</button>
  </div>
</section>
</main>
<div id="death-wash" aria-hidden="true"></div>
<section id="hud" hidden aria-label="Match status"><div class="hud-top"><div class="hud-score"><small id="score-label">Energy</small><strong id="score">180</strong><div class="stat-line"><span id="rank">#21</span> / <span id="population">21</span> · <span id="time">0:00</span></div><span id="hud-mode" aria-label="Endless mode">ENDLESS</span><span id="bounty-target" hidden aria-live="polite"></span></div><div class="hud-right"><div class="leaderboard"><h3>Leaderboard <span>✦</span></h3><div id="leaders"></div></div><div class="hud-actions"><button class="icon-button settings-open" aria-label="Settings">${settingsIcon}</button><button id="pause" class="icon-button" aria-label="Pause game">Ⅱ</button></div></div></div><div id="combo-hud" hidden><div class="combo-row"><strong id="combo-count">×3</strong><span id="combo-label">COIL FLOW</span></div><div id="combo-bar-track"><span id="combo-bar-fill"></span></div></div><div id="graze-pill" hidden aria-live="polite"><strong>GRAZE SURGE</strong><span>+FLOW · -CD</span></div><div id="combat-feedback" class="combat-feedback" hidden role="status" aria-live="polite"><strong id="combat-feedback-tag"></strong><span id="combat-feedback-sub"></span></div><div id="toast" hidden role="status"></div><div id="unlock-notice" hidden role="status" aria-live="polite"></div><div id="bounty-world-marker" hidden aria-hidden="true">✦</div><div id="death-contact" hidden aria-hidden="true"></div><section id="respawn-notice" class="respawn-notice" hidden role="status" aria-live="polite" aria-label="Respawning. Countdown"><span class="resting-flower" aria-hidden="true">${emblemSmall}</span><h2>Respawning</h2><p id="respawn-reason"></p><span id="respawn-count-label" class="respawn-count-label">Respawning in</span><strong id="respawn-count">3</strong><span id="respawn-units" class="respawn-seconds">seconds</span></section><div class="hud-bottom"><div class="mini-wrap"><canvas id="minimap" width="240" height="240" role="img" aria-label="Minimap: your arrow, rival dots, and arena boundary"></canvas></div><div class="abilities"><button id="boost" class="ability-button boost-button"><strong>Boost</strong><small id="boost-status">Hold</small><kbd>Space</kbd></button><button id="ability" class="ability-button"><strong id="ability-name">Fox Rush</strong><small id="ability-status">Ready</small><kbd>E</kbd><span class="cool-fill" id="cool-fill"></span></button><button id="nuke" hidden class="ability-button nuke-button"><strong id="ultimate-name">Hollow Purple</strong><small id="nuke-status">Ready</small><kbd>V</kbd><span class="cool-fill" id="nuke-fill"></span></button></div></div><div class="joystick" id="joystick" aria-label="Steering joystick"><span id="stick"></span></div><section id="practice-guide" hidden aria-label="Guided practice"><b id="practice-step">Step 1 / 4</b><span id="practice-instruction" aria-live="polite"></span><small id="practice-detail"></small><div><button id="practice-skip" class="secondary-button">Skip step</button><button id="practice-exit" class="secondary-button">Leave practice</button></div></section></section>
<section id="pause-modal" class="modal" hidden role="dialog" aria-modal="true" aria-labelledby="pause-title"><div class="modal-card pause-card">
  <div class="modal-flower" aria-hidden="true">${emblemSmall}</div><h2 id="pause-title">Paused</h2><p>The match is paused. Resume to continue.</p>
  <button id="resume" class="play-button">Resume <span aria-hidden="true">↗</span></button>
  <div class="pause-tools">${tools}</div>
  <div class="pause-actions"><button id="end-recap" class="secondary-button">End run &amp; recap</button><button id="quit" class="secondary-button quiet-button">Back to lobby</button></div>
</div></section>
<section id="results" class="modal" hidden role="dialog" aria-modal="true" aria-labelledby="results-title"><div class="modal-card results-card">
  <div class="modal-header"><span class="sheet-icon" aria-hidden="true">${emblemSmall}</span><h2 id="results-title">Run complete</h2></div>
  <div class="modal-scroll"><p id="death-reason"></p><p id="result-record" class="result-record"></p>
    <div class="results-grid"><div><strong id="result-score">0</strong><small id="result-score-label">Peak energy</small></div><div><strong id="result-time">0:00</strong><small>Time played</small></div><div><strong id="result-kills">0</strong><small>Eliminations</small></div><div><strong id="result-combo">0</strong><small>Peak combo</small></div></div>
    <p id="bounty-results" hidden></p><p id="session-progress" class="session-progress"></p><p id="session-unlocks" class="session-unlocks"></p>
    <div class="result-actions"><button id="restart" class="play-button">Play again <span aria-hidden="true">↗</span></button><button id="result-challenges" class="secondary-button challenges-open">View challenges</button><button id="change" class="secondary-button quiet-button">Choose a character</button></div>
  </div>
</div></section>
<dialog id="help-dialog" class="sheet" aria-labelledby="help-title">
  <div class="sheet-header"><span class="sheet-icon" aria-hidden="true">?</span><h2 id="help-title">How to play</h2><button class="close-button" aria-label="Close help">×</button></div>
  <div class="sheet-scroll"><p class="help-intro">Collect energy orbs to grow your snake and chain Coil Flow streaks. Avoid other snakes’ heads and bodies and stay inside the arena boundary. You can cross your own body safely. Steer with the mouse, arrow keys, or touch joystick.</p>
    <div class="control-guide"><span><kbd>Mouse / arrows</kbd><span>Steer</span></span><span><kbd id="help-boost-key">Space</kbd><span>/ click Boost · spends energy</span></span><span><kbd id="help-ability-key">E</kbd><span>/ right-click · Use ability</span></span><span><kbd id="help-ultimate-key">V</kbd><span>Use ultimate</span></span><span><kbd>Esc</kbd><span>Pause</span></span></div>
    <p class="touch-guide">Normal Boost moves you 70% faster and spends 24 energy per second. It stops at minimum energy. On touch screens, steer with the joystick and tap the ability buttons.</p><button id="practice-start" class="secondary-button practice-button">Try guided practice</button>
    <details class="help-details"><summary>Match modes</summary>${Object.entries(MODE_DESCRIPTIONS).map(([mode, description]) => `<p><b>${({endless:'Endless', sprint:'3-Min Sprint', bounty:'Bounty Hunt', practice:'Practice'} as const)[mode as keyof typeof MODE_DESCRIPTIONS]}.</b> ${description}</p>`).join("")}</details>
    <details class="help-details"><summary>Character skills</summary><div class="help-skills">${CHARACTERS.map((c) => `<article><h3>${c.name}<span>${c.cooldown}s cooldown</span></h3><p><b>${c.power}.</b> ${c.description}</p></article>`).join("")}</div></details>
    <details class="help-details"><summary>Ultimates</summary><div class="help-skills">${CHARACTERS.map(c => { const u = ultimateFor(c.id); return `<article><h3>${c.name}: ${u.name}<span>${u.duration}s attack · ${u.cooldown}s cooldown</span></h3><p>${u.description}</p></article>`; }).join("")}</div></details>
  </div>
</dialog>
<dialog id="character-dialog" class="sheet character-sheet" aria-labelledby="character-title">
  <div class="sheet-header"><span class="sheet-icon" aria-hidden="true">✦</span><h2 id="character-title">Kitsu abilities</h2><button class="close-button" aria-label="Close character details">×</button></div>
  <div class="sheet-scroll"><article><span class="skill-badge"><kbd id="menu-ability-key">E</kbd><span id="power-name">Fox Rush</span></span><p id="hero-description"></p><small id="ability-cooldown"></small></article><article><span id="purple-badge" class="skill-badge purple" hidden><kbd id="menu-ultimate-key">V</kbd><span id="ultimate-badge-name">Fox Spirit Bomb</span></span><p id="ultimate-description"></p><small id="ultimate-timing"></small></article></div>
</dialog>
<dialog id="settings-dialog" class="sheet settings-sheet" aria-labelledby="settings-title">
  <div class="sheet-header"><span class="sheet-icon" aria-hidden="true">⚙</span><h2 id="settings-title">Settings</h2><button class="close-button" aria-label="Close settings">×</button></div>
  <div class="settings-tabs" role="tablist" aria-label="Settings sections">
    <button id="settings-tab-controls" role="tab" aria-selected="true" aria-controls="settings-panel-controls" tabindex="0" data-settings-tab="controls">Controls</button>
    <button id="settings-tab-appearance" role="tab" aria-selected="false" aria-controls="settings-panel-appearance" tabindex="-1" data-settings-tab="appearance">Appearance</button>
    <button id="settings-tab-audio" role="tab" aria-selected="false" aria-controls="settings-panel-audio" tabindex="-1" data-settings-tab="audio">Audio</button>
    <button id="settings-tab-accessibility" role="tab" aria-selected="false" aria-controls="settings-panel-accessibility" tabindex="-1" data-settings-tab="accessibility">Accessibility</button>
  </div>
  <div class="sheet-scroll settings-scroll">
    <section id="settings-panel-controls" class="settings-section" role="tabpanel" aria-labelledby="settings-tab-controls" tabindex="0"><h3>Controls</h3><div class="binding-list">${(["boost","ability","ultimate"] as const).map(action => `<button class="secondary-button key-binding" data-action="${action}" aria-label="Change ${action} key"><span>${action}</span><kbd></kbd></button>`).join("")}</div><p id="binding-note" role="status">Select a control, then press a letter, number, or Space.</p><h4>Touch layout</h4><div class="setting-choices" role="group" aria-label="Touch handedness"><button class="secondary-button touch-hand-choice" data-hand="left" aria-pressed="true">Left steer</button><button class="secondary-button touch-hand-choice" data-hand="right" aria-pressed="false">Right steer</button></div><div class="setting-choices" role="group" aria-label="Touch control size"><button class="secondary-button touch-size-choice" data-size="standard" aria-pressed="true">Standard</button><button class="secondary-button touch-size-choice" data-size="large" aria-pressed="false">Large</button></div><div id="touch-preview" class="touch-preview" aria-label="Touch layout preview"><span>Steer</span><span>Boost · Ability · Ultimate</span></div><button class="secondary-button settings-reset" data-section="controls">Reset controls</button></section>
    <section id="settings-panel-appearance" class="settings-section" role="tabpanel" aria-labelledby="settings-tab-appearance" tabindex="0" hidden><h3>Appearance</h3><h4>Graphics</h4><div class="setting-choices" role="group" aria-label="Graphics quality">${(["auto","low","high"] as const).map(choice => `<button class="secondary-button quality-choice" data-quality="${choice}" aria-pressed="false">${choice}</button>`).join("")}</div><h4>Camera angle</h4><div class="setting-choices" role="group" aria-label="Gameplay camera angle"><button class="secondary-button camera-angle-choice" data-camera-angle="classic" aria-pressed="true">Classic 60°</button><button class="secondary-button camera-angle-choice" data-camera-angle="shallow" aria-pressed="false">Scenic 48°</button></div><button class="secondary-button settings-reset" data-section="appearance">Reset appearance</button></section>
    <section id="settings-panel-audio" class="settings-section" role="tabpanel" aria-labelledby="settings-tab-audio" tabindex="0" hidden><h3>Audio</h3><button class="sound-toggle secondary-button" aria-label="Mute sound">Sound on</button><label class="volume-label" for="volume-music"><span>Music</span><output id="value-music"></output></label><input id="volume-music" type="range" min="0" max="100" step="1">${(["effects", "voices"] as const).map((channel) => `<label class="volume-label" for="volume-${channel}"><span>${channel[0].toUpperCase() + channel.slice(1)}</span><output id="value-${channel}"></output></label><input id="volume-${channel}" type="range" min="0" max="100" step="1">`).join("")}<button id="voice-preview" class="secondary-button">Preview character voice</button><button class="secondary-button settings-reset" data-section="audio">Reset audio</button><p id="audio-note" class="audio-note" role="status"></p></section>
    <section id="settings-panel-accessibility" class="settings-section" role="tabpanel" aria-labelledby="settings-tab-accessibility" tabindex="0" hidden><h3>Accessibility</h3><h4>Motion</h4><div class="setting-choices" role="group" aria-label="Motion preference"><button class="secondary-button motion-choice" data-motion="system" aria-pressed="false">System</button><button class="secondary-button motion-choice" data-motion="reduced" aria-pressed="false">Reduced</button></div><button id="flash-toggle" class="secondary-button" aria-pressed="false">Reduced flashes: Off</button><button id="camera-toggle" class="secondary-button" aria-pressed="true">Cinematic camera: On</button><button class="secondary-button settings-reset" data-section="accessibility">Reset accessibility</button></section>
  </div>
  <div class="settings-footer"><button class="secondary-button credits-open settings-credits">Credits</button></div>
</dialog>
<dialog id="challenges-dialog" class="sheet challenges-sheet" aria-labelledby="challenges-title">
  <div class="sheet-header"><span class="sheet-icon" aria-hidden="true">✦</span><h2 id="challenges-title">Challenges & cosmetics</h2><button class="close-button" aria-label="Close challenges">×</button></div>
  <div class="sheet-scroll"><p>Play to earn body skins and boost trails. Progress is saved on this device.</p><div id="challenge-list" class="challenge-list"></div><h3>Snake skins</h3><div id="skin-choices" class="cosmetic-choices" role="group" aria-label="Snake skins"></div><h3>Boost trails</h3><div id="trail-choices" class="cosmetic-choices" role="group" aria-label="Boost trails"></div></div>
</dialog>
<dialog id="credits-dialog" class="sheet"><button class="close-button" aria-label="Close credits">×</button><span class="sheet-icon" aria-hidden="true">✦</span><h2>Made by Denz.</h2><p>Anime Coil 2.0 · Custom Blender fighter heads and Kurama sculpture, Shibuya &amp; Crimson Torii arenas, kinetic typography intro, and CC0-1.0 + procedural soundscape.</p><p>Japanese speech: <b>VOICEVOX Nemo</b> (generated locally; no voice service is needed to play). Sound effects: <b>CC0-1.0</b> Rubberduck &amp; Kenney foley packs.</p><p>Built with Three.js, TypeScript, and Vite. The arena and game run locally in your browser.</p></dialog>
<section id="fatal" hidden role="alert"><h2>3D graphics are unavailable.</h2><p>Try the top-down arcade view or reload the game.</p><a href="?view=arcade" class="secondary-button">Open arcade view</a><button id="reload" class="play-button">Try again</button></section>`;
