/*! ShelterPawtners — Dimensional rotation (06). CSS 3D + inline SVG, no dependencies.
 * The mark is rebuilt as a small diorama: the house frame and the paw-face are
 * separate extruded planes, with the eyes floating just in front, so a gentle
 * turntable sway produces real parallax (the pet "inside" the home).
 *
 *   const fx = new SPDepth(hostElement, { intensity: 1 });
 *   fx.pause(); fx.play(); fx.replay(); fx.setSpeed(0.5); fx.setIntensity(1.3);
 *
 * Requires sp-geometry.js. Uses the Web Animations API (element.animate).
 * prefers-reduced-motion: renders a static, slightly angled pose and never moves.
 */
(function () {
  "use strict";
  var G = window.SP_GEOMETRY;
  if (!G) throw new Error("sp-depth.js needs sp-geometry.js loaded first");
  var uid = 0;
  var NS = "http://www.w3.org/2000/svg";
  var DUR = 7000;

  function grad(id, v, stops) {
    return '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + v.x1 + '" y1="' + v.y1 + '" x2="' + v.x2 + '" y2="' + v.y2 + '">' +
      stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join("") + "</linearGradient>";
  }
  function svg(inner) {
    return '<svg xmlns="' + NS + '" viewBox="0 0 1000 850" aria-hidden="true" focusable="false">' + inner + "</svg>";
  }
  var houseD = function () { var h = G.house; return [h.roof, h.chimney, h.wallL, h.wallR]; };
  var houseG = function (stroke) {
    return '<g fill="none" stroke="' + stroke + '" stroke-width="' + G.stroke + '" stroke-linecap="round" stroke-linejoin="round">' +
      houseD().map(function (d) { return '<path d="' + d + '"/>'; }).join("") + "</g>";
  };
  var pawSil = function (fill) {
    return '<g fill="' + fill + '"><path d="' + G.toes.join(" ") + '"/><path fill-rule="evenodd" d="' + G.pad + " " + G.heart + '"/><path d="' + G.tongue + '"/></g>';
  };

  function SPDepth(host, opts) {
    opts = opts || {};
    var p = "spd" + ++uid;
    this.host = host;
    this.speed = 1;
    this.intensity = opts.intensity == null ? 1 : opts.intensity;
    this.reduced = !!opts.reducedMotion || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    host.classList.add("spd-host");
    host.setAttribute("role", "img");
    host.setAttribute("aria-label", "ShelterPawtners");

    var layers = [];
    var L = function (z, html, cls) { layers.push('<div class="spd-layer ' + (cls || "") + '" style="--z:' + z + '">' + html + "</div>"); };
    // house: extrusion back-to-front, then the face with a moving sheen
    for (var i = 12; i >= 1; i--) L(-i * 2.2, svg(houseG(i === 12 ? "#0B1022" : "url(#" + p + "s" + ")") + (i === 1 ? "" : "")), "spd-ex");
    L(0, svg(
      "<defs>" + grad(p + "h", G.houseGradVec, G.houseStops) +
      '<linearGradient id="' + p + 'sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="' + p + 'm" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="850">' + houseG("#fff") + pawSil("#fff") + "</mask></defs>" +
      houseG("url(#" + p + "h)")
    ));
    // paw-face plane floats 40u in front of the house
    for (var j = 10; j >= 1; j--) L(40 - j * 2.2, svg(pawSil(j === 10 ? "#0A1020" : "url(#" + p + "s)")), "spd-ex");
    L(40, svg(
      "<defs>" + grad(p + "w", G.pawGradVec, G.pawStops) + "</defs>" +
      pawSil("url(#" + p + "w)") +
      '<g fill="' + G.palette.whisker + '">' + G.whiskers.map(function (d) { return '<path d="' + d + '"/>'; }).join("") + "</g>"
    ));
    L(52, svg(
      '<g fill="' + G.palette.ink + '"><path d="' + G.eyes.L + '"/><path d="' + G.eyes.R + '"/></g>' +
      '<g fill="' + G.palette.catchlight + '"><path d="' + G.highlights.L + '"/><path d="' + G.highlights.R + '"/></g>'
    ));
    // sheen sits on top of both faces, masked to the silhouette
    L(53, svg(
      '<defs><linearGradient id="' + p + 'sh2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="' + p + 'm2" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="850">' + houseG("#fff") + pawSil("#fff") + "</mask></defs>" +
      '<g mask="url(#' + p + 'm2)"><rect class="spd-sheen" x="-260" y="-100" width="220" height="1100" fill="url(#' + p + 'sh2)" transform="rotate(18 500 425)"/></g>'
    ), "spd-sheen-layer");

    host.innerHTML =
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<linearGradient id="' + p + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C2468"/><stop offset=".5" stop-color="#173A62"/><stop offset="1" stop-color="#0E4A4C"/></linearGradient>' +
      "</defs></svg>" +
      '<div class="spd-scene"><div class="spd-shadow"></div><div class="spd-rig">' + layers.join("") + "</div></div>";

    this.rig = host.querySelector(".spd-rig");
    this.sheen = host.querySelector(".spd-sheen");
    this.shadow = host.querySelector(".spd-shadow");
    this._build();
  }

  SPDepth.prototype._build = function () {
    (this.anims || []).forEach(function (a) { a.cancel(); });
    var A = 30 * this.intensity, X = 9;
    var timing = { duration: DUR, iterations: Infinity, direction: "alternate", easing: "cubic-bezier(.45,.05,.55,.95)" };
    if (this.reduced) {
      this.rig.style.transform = "rotateX(" + X + "deg) rotateY(-14deg)";
      this.anims = [];
      return;
    }
    this.rig.style.transform = "";
    this.anims = [
      this.rig.animate([
        { transform: "rotateX(" + X + "deg) rotateY(" + -A + "deg)" },
        { transform: "rotateX(" + (X * 0.4) + "deg) rotateY(" + A + "deg)" },
      ], timing),
      this.sheen.animate([{ transform: "translateX(0px)" }, { transform: "translateX(1500px)" }], timing),
      this.shadow.animate([
        { transform: "translateX(6%) scaleX(.86)", opacity: 0.55 },
        { transform: "translateX(-6%) scaleX(.86)", opacity: 0.55 },
      ], timing),
    ];
    this.anims.forEach(function (a) { a.updatePlaybackRate ? a.updatePlaybackRate(this.speed) : (a.playbackRate = this.speed); }, this);
  };

  SPDepth.prototype.play = function () { this.anims.forEach(function (a) { a.play(); }); };
  SPDepth.prototype.pause = function () { this.anims.forEach(function (a) { a.pause(); }); };
  SPDepth.prototype.replay = function () { this.anims.forEach(function (a) { a.currentTime = 0; a.play(); }); };
  SPDepth.prototype.setSpeed = function (s) { this.speed = s; this.anims.forEach(function (a) { a.playbackRate = s; }); };
  SPDepth.prototype.setIntensity = function (i) { var t = this.anims[0] && this.anims[0].currentTime; this.intensity = i; this._build(); if (t != null) this.anims.forEach(function (a) { a.currentTime = t; }); };
  SPDepth.prototype.setReducedMotion = function (b) { this.reduced = b; this._build(); };
  SPDepth.prototype.setLoop = function () {};
  SPDepth.prototype.destroy = function () { (this.anims || []).forEach(function (a) { a.cancel(); }); this.host.innerHTML = ""; };
  Object.defineProperty(SPDepth.prototype, "isPlaying", { get: function () { return !!(this.anims[0] && this.anims[0].playState === "running"); } });

  // Minimal required styles (injected once so the runtime is a single file).
  if (!document.getElementById("spd-style")) {
    var st = document.createElement("style");
    st.id = "spd-style";
    st.textContent =
      ".spd-host{position:relative;display:block;aspect-ratio:1000/850;container-type:inline-size}" +
      ".spd-scene{position:absolute;inset:0;perspective:1800px;perspective-origin:50% 40%}" +
      ".spd-rig{position:absolute;inset:6%;transform-style:preserve-3d}" +
      ".spd-layer{position:absolute;inset:0;transform:translateZ(calc(var(--z) * 0.088cqw))}" +
      ".spd-layer svg{width:100%;height:100%;display:block;overflow:visible}" +
      ".spd-ex{filter:brightness(.92)}" +
      ".spd-shadow{position:absolute;left:22%;right:22%;bottom:3%;height:7%;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.55),transparent);filter:blur(6px)}";
    document.head.appendChild(st);
  }

  window.SPDepth = SPDepth;
})();
