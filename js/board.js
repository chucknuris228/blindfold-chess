// ===========================================================
// board.js — draws the (normally empty) board and reports clicks.
// It knows nothing about chess rules; main.js decides what
// to show via render().
// ===========================================================

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Piece images: img/pieces/wN.svg etc. (cburnett set, CC BY-SA 3.0)
const pieceSrc = (p) => `img/pieces/${p.color}${p.type.toUpperCase()}.svg`;

export class BoardView {
  /**
   * @param {HTMLElement} el
   * @param {(square: string) => void} onSquareClick
   */
  constructor(el, onSquareClick) {
    this.el = el;
    this.onSquareClick = onSquareClick;
    this.orientation = 'w';
    this.squares = new Map();   // "e4" -> button element
    this._build();
  }

  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this._build();
  }

  flip() { this.setOrientation(this.orientation === 'w' ? 'b' : 'w'); }

  /** Create the 64 square buttons in display order for the current orientation. */
  _build() {
    this.el.innerHTML = '';
    this.squares.clear();
    const ranks = this.orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const files = this.orientation === 'w' ? FILES : [...FILES].reverse();

    for (const r of ranks) {
      for (const f of files) {
        const sq = f + r;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sq ' + ((FILES.indexOf(f) + r) % 2 === 0 ? 'light' : 'dark');  // a1 is dark
        btn.dataset.square = sq;
        btn.setAttribute('aria-label', sq);
        btn.addEventListener('click', () => this.onSquareClick(sq));
        this.el.appendChild(btn);
        this.squares.set(sq, btn);
      }
    }
  }

  /**
   * @param {object} state
   * @param {(sq:string)=>({type:string,color:string}|undefined)|null} state.pieceAt  null = blindfold
   * @param {string|null} state.selected   square chosen as "from"
   * @param {{from:string,to:string}|null} state.lastMove
   * @param {'edges'|'all'|'none'} state.coords
   */
  render({ pieceAt = null, selected = null, lastMove = null, coords = 'edges' }) {
    const bottomRank = this.orientation === 'w' ? '1' : '8';
    const leftFile = this.orientation === 'w' ? 'a' : 'h';

    for (const [sq, btn] of this.squares) {
      btn.classList.toggle('sel', sq === selected);
      btn.classList.toggle('last', !!lastMove && (sq === lastMove.from || sq === lastMove.to));

      let html = '';
      const piece = pieceAt ? pieceAt(sq) : null;

      if (piece) {
        html += `<img class="piece" src="${pieceSrc(piece)}" alt="" draggable="false">`;
      } else if (coords === 'all') {
        html += `<span class="coord center">${sq}</span>`;
      }
      if (coords !== 'none' && !(coords === 'all' && !piece)) {
        if (sq[0] === leftFile) html += `<span class="coord rank">${sq[1]}</span>`;
        if (sq[1] === bottomRank) html += `<span class="coord file">${sq[0]}</span>`;
      }
      btn.innerHTML = html;
    }
  }

  /** Briefly flash squares red (illegal move feedback). */
  flashBad(squares) {
    for (const sq of squares) {
      const btn = this.squares.get(sq);
      if (!btn) continue;
      btn.classList.remove('bad');
      void btn.offsetWidth;          // restart the CSS animation
      btn.classList.add('bad');
      setTimeout(() => btn.classList.remove('bad'), 750);
    }
  }
}
