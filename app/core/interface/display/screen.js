'use strict';

// A classic script lets both file: pages share markup without fetching an HTML fragment.
document.body.insertAdjacentHTML('afterbegin', `
  <main>
    <header>
      <nav class="player-tools" data-label="menus">
        <button id="options-open" data-text="options" aria-haspopup="dialog" aria-describedby="options-current"></button>
        <button id="help-open" data-text="help" aria-haspopup="dialog"></button>
        <button id="scores-open" data-text="scores" aria-haspopup="dialog"></button>
        <div class="player-current">
          <small id="options-current"></small>
          <small><span data-text="user"></span> <bdi id="current-user"></bdi></small>
        </div>
      </nav>
      <h1 aria-label="Brickwave"><span data-word="BRICK">BRICK</span><span data-word="WAVE">WAVE</span></h1>
      <div class="tools">
        <button id="sound" data-label="sound" aria-pressed="true">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path data-icon="speaker"/>
            <path data-icon="volume" class="on"/>
            <path data-icon="mute" class="off"/>
          </svg>
        </button>
        <button id="pause" disabled>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path data-icon="pause" class="on"/>
            <path data-icon="resume" class="off"/>
          </svg>
        </button>
      </div>
    </header>

    <aside class="left" data-label="gameStatus">
      <section class="stats">
        <div>
          <h2><span data-text="score"></span></h2>
          <div id="score">000000</div>
        </div>
        <div>
          <h2><span data-text="livesHeading"></span></h2>
          <div id="lives" role="img">
            <i></i><i></i><i></i>
          </div>
        </div>
        <div>
          <h2><span data-text="board"></span></h2>
          <div class="number"><span id="level">01</span><span class="total">/ 03</span></div>
          <div id="name"></div>
        </div>
      </section>
      <p id="score-result" role="status"></p>
    </aside>

    <div id="cabinet">
      <div id="arena">
        <canvas id="board" width="640" height="640" tabindex="-1" data-label="playfield" aria-describedby="tip"
          data-text="canvasRequired"></canvas>
        <div id="prompt">
          <div role="status">
            <h2 id="message"></h2>
            <p id="detail"></p>
          </div>
          <button id="action">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path data-icon="action"/>
            </svg>
            <span></span>
          </button>
          <div class="prompt-tail">
            <div class="hint"><span id="mouse-hint" hidden></span><span id="key-hint"></span></div>
            <button id="restart" data-text="restart" hidden></button>
          </div>
        </div>
        <div id="abilities" data-label="abilities">
          <button hidden data-ability="switchback" aria-keyshortcuts="X" data-title="switchbackHint">
            <kbd>X</kbd> <span data-text="switchback"></span> <b></b>
          </button>
          <button hidden data-ability="sideStep" aria-keyshortcuts="C" data-title="sideStepHint">
            <kbd>C</kbd> <span data-text="sideStep"></span> <b></b>
          </button>
        </div>
      </div>
    </div>

    <aside class="right" data-label="inPlay">
      <div id="rally-status" hidden>
        <section aria-labelledby="falling-heading">
          <h2 id="falling-heading"><span data-text="falling"></span> <small id="falling-count"></small></h2>
          <ul id="falling-list" aria-labelledby="falling-heading" hidden></ul>
          <p id="falling-empty" data-text="noDrops"></p>
        </section>
        <section aria-labelledby="active-heading">
          <h2 id="active-heading"><span data-text="active"></span></h2>
          <ul id="active-list" aria-labelledby="active-heading" hidden></ul>
          <p id="active-empty" data-text="noEffects"></p>
        </section>
      </div>
    </aside>
    <footer id="tip" role="status"></footer>
    <div id="audio-error" role="alert"></div>
    <div id="touch-controls" role="group" data-label="touchControls" hidden>
      <div id="touch-abilities">
        <button id="touch-switchback" type="button" data-ability="switchback"><span data-text="switchback"></span><b></b></button>
        <button id="touch-side-step" type="button" data-ability="sideStep"><span data-text="sideStep"></span><b></b></button>
      </div>
      <div id="touch-actions">
        <button id="touch-action" type="button"></button>
        <button id="touch-pause" type="button"></button>
        <button id="touch-restart" type="button" aria-haspopup="dialog" data-text="restart"></button>
      </div>
      <div id="touch-steer"><span aria-hidden="true">&#8596;</span><b data-text="steer"></b><span aria-hidden="true">&#8596;</span></div>
    </div>
  </main>
`);
