/* ============================================================
   Undo / redo for the room you're decorating
   ------------------------------------------------------------
   Snapshots rather than commands. A room's layout is a handful of
   small objects, so copying the whole thing before each change is
   cheaper to reason about than maintaining a do/undo pair for every
   action — and it cannot miss a mutation path, which matters here
   because a single drag can move a sticker, lift it off a shelf and
   snap it onto another one before it lets go.

   What's in scope is the room: where things sit, how big they are,
   which way they face, what's on the walls and floor. What's out of
   scope is anything that cost you something — coins, unlocks, rooms,
   nooks. Undo rearranges furniture; it never gives money back or
   takes a purchase away, so there's no path here to an inconsistent
   wallet.

   History belongs to the room you're in. Leaving it clears the
   stacks, so Ctrl+Z can never reach back and quietly rewrite a room
   you're no longer looking at.
   ============================================================ */
(function (SN) {
  'use strict';

  var LIMIT = 40;               // deep enough for a decorating session
  var undoStack = [], redoStack = [];
  var heldRoom = null;          // which room these stacks describe

  var History = SN.History = {};

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function snapshot() {
    var room = SN.state.activeRoom;
    return {
      room: room,
      layout: clone(SN.currentLayout() || []),
      style: clone(SN.roomStyle(room) || {})
    };
  }

  function restore(s) {
    SN.state.layouts[s.room] = clone(s.layout);
    SN.state.roomStyles[s.room] = clone(s.style);
    SN.save();
    SN.Room.render();
    if (SN.Tray && SN.Tray.render) SN.Tray.render();   // the "On" badge on surfaces
  }

  /** Forget everything — on entering a room, switching nook, or resetting. */
  History.reset = function () {
    undoStack = [];
    redoStack = [];
    heldRoom = SN.state ? SN.state.activeRoom : null;
  };

  /**
   * Call immediately *before* changing the room. Snapshots the current
   * state so the change can be taken back.
   */
  History.record = function () {
    if (!SN.state) return;
    // Entering a different room starts a fresh history rather than letting
    // an undo reach into the room you just left.
    if (heldRoom !== SN.state.activeRoom) History.reset();

    undoStack.push(snapshot());
    if (undoStack.length > LIMIT) undoStack.shift();
    redoStack = [];              // a new change abandons the redo branch
  };

  History.canUndo = function () { return undoStack.length > 0; };
  History.canRedo = function () { return redoStack.length > 0; };

  History.undo = function () {
    if (!undoStack.length) return false;
    redoStack.push(snapshot());
    restore(undoStack.pop());
    return true;
  };

  History.redo = function () {
    if (!redoStack.length) return false;
    undoStack.push(snapshot());
    restore(redoStack.pop());
    return true;
  };

  History.depth = function () { return { undo: undoStack.length, redo: redoStack.length }; };

  /* ── Keyboard ───────────────────────────────────────────── */

  function typing(el) {
    var tag = (el && el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || (el && el.isContentEditable);
  }

  /** Only while actually decorating — not over the grid, picker or a dialog. */
  function decorating() {
    var app = document.getElementById('app');
    if (!app || app.hidden) return false;
    return ['modalOverlay', 'settingsOverlay', 'arcadeOverlay', 'newProfileOverlay']
      .every(function (id) {
        var el = document.getElementById(id);
        return !el || el.hidden;
      });
  }

  History.init = function () {
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'z' && e.key !== 'Z' && e.key !== 'y' && e.key !== 'Y') return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (typing(e.target) || !decorating()) return;

      // Cmd+Z / Ctrl+Z undoes; add Shift, or use Ctrl+Y, to redo.
      var wantRedo = (e.key === 'y' || e.key === 'Y') || e.shiftKey;
      e.preventDefault();

      var moved = wantRedo ? History.redo() : History.undo();
      // A soft click when something moved, a flat tone when the stack is
      // empty — enough to tell "nothing left" from "nothing happened".
      SN.Audio.play(moved ? 'ui.tap' : 'ui.cancel');
    });
  };

})(window.SN = window.SN || {});
