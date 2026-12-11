/* 过场动画：只有 GSAP 可用时才接管，内容本身不依赖 JS */
(function () {
  'use strict';

  var gsap = window.gsap;
  if (!gsap) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var docEl = document.documentElement;

  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  function debounce(fn, wait) {
    var timer;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, wait);
    };
  }

  function onEnter(el, fn, threshold) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    var io = new IntersectionObserver(function (entries) {
      each(entries, function (entry) {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        fn();
      });
    }, { threshold: threshold || 0.15, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
  }

  /* ---------- 章节内容淡入 ---------- */

  function show(el, animate) {
    if (el.getAttribute('data-shown')) return;
    el.setAttribute('data-shown', '1');
    if (el.classList.contains('sec-title')) el.classList.add('is-in');
    if (animate) {
      gsap.to(el, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' });
    } else {
      gsap.set(el, { opacity: 1, y: 0 });
    }
  }

  if (!reduce) {
    docEl.classList.add('js');

    var pending = [];

    function drop(el) {
      var i = pending.indexOf(el);
      if (i > -1) pending.splice(i, 1);
    }

    each(document.querySelectorAll('.section > .wrap > *'), function (el) {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9) {
        show(el, false);
        return;
      }
      pending.push(el);
      onEnter(el, function () { drop(el); show(el, true); });
    });

    /* 快速滑动时 IntersectionObserver 可能不触发，这里按到达过的最深位置补一次扫描 */
    var timer;
    var deepest = window.scrollY;
    var reachedBottom = false;

    function sweep() {
      var limit = reachedBottom ? Infinity : deepest + window.innerHeight * 0.9;
      pending.slice().forEach(function (el) {
        if (el.getBoundingClientRect().top + window.scrollY >= limit) return;
        drop(el);
        show(el, false);
      });
      if (!pending.length) window.removeEventListener('scroll', onScroll);
    }

    function onScroll() {
      deepest = Math.max(deepest, window.scrollY);
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 40) {
        reachedBottom = true;
      }
      clearTimeout(timer);
      timer = setTimeout(sweep, 120);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
  } else {
    each(document.querySelectorAll('.sec-title'), function (el) { el.classList.add('is-in'); });
  }

  /* ---------- 首屏 ---------- */

  if (!reduce) {
    gsap.from('.lead-line', { opacity: 0, y: 14, duration: 0.6, stagger: 0.08, ease: 'power2.out' });

    each(document.querySelectorAll('[data-count]'), function (el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var decimals = parseInt(el.getAttribute('data-decimals'), 10) || 0;
      var state = { v: 0 };
      gsap.to(state, {
        v: target,
        duration: 0.8,
        delay: 0.3,
        ease: 'power2.out',
        onUpdate: function () { el.textContent = state.v.toFixed(decimals); }
      });
    });
  }

  /* ---------- 六段流水线 ---------- */

  (function () {
    var wrap = document.querySelector('[data-pipeline]');
    if (!wrap) return;
    var segs = Array.prototype.slice.call(wrap.querySelectorAll('.seg'));
    var token = wrap.querySelector('.pipeline-token');
    if (!segs.length || !token) return;

    var tl = null;
    var played = false;

    function center(seg) { return seg.offsetTop + seg.offsetHeight / 2 - 4.5; }

    function lightAll() {
      each(segs, function (seg) { seg.classList.add('is-lit'); });
    }

    function build() {
      if (tl) tl.kill();
      tl = gsap.timeline({ paused: true });
      tl.set(token, { opacity: 1 }, 0);
      segs.forEach(function (seg, i) {
        var at = i * 0.3;
        tl.to(token, { top: center(seg), duration: 0.3, ease: 'power1.inOut' }, at);
        tl.add(function () { seg.classList.add('is-lit'); }, at + 0.15);
      });
    }

    function finish() {
      lightAll();
      gsap.set(token, { opacity: 1, top: center(segs[segs.length - 1]) });
    }

    if (reduce) { finish(); return; }

    build();
    onEnter(wrap, function () { played = true; tl.play(); });
    window.addEventListener('resize', debounce(function () {
      build();
      if (played) finish();
    }, 200));
  })();

  /* ---------- Unfold 重排 ---------- */

  (function () {
    var figure = document.querySelector('[data-uf]');
    if (!figure) return;
    var stage = figure.querySelector('[data-uf-stage]');
    var replay = figure.querySelector('[data-uf-replay]');
    if (!stage) return;

    var cells = [];
    var i;
    for (i = 0; i < 36; i++) {
      var el = document.createElement('span');
      el.className = 'uf-cell';
      el.textContent = String(i);
      stage.appendChild(el);
      cells.push(el);
    }

    /* 像素 i 在 6×6 特征图里的位置，以及它重排后的通道和 token */
    function coord(index) {
      var r = Math.floor(index / 6);
      var c = index % 6;
      var pr = Math.floor(r / 2);
      var pc = Math.floor(c / 2);
      return {
        row: r,
        col: c,
        patch: pr * 3 + pc,
        channel: (r % 2) * 2 + (c % 2)
      };
    }

    function patchClass(index) {
      var k = coord(index);
      return (Math.floor(k.row / 2) + Math.floor(k.col / 2)) % 2 === 0 ? 'is-patch-a' : 'is-patch-b';
    }

    function clearClasses() {
      each(cells, function (cell) {
        cell.classList.remove('is-patch-a', 'is-patch-b', 'is-chan-a', 'is-chan-b', 'is-token');
      });
    }

    function paintPatches() {
      each(cells, function (cell, index) { cell.classList.add(patchClass(index)); });
    }

    function paintChannels() {
      each(cells, function (cell, index) {
        cell.classList.remove('is-patch-a', 'is-patch-b');
        cell.classList.add(coord(index).channel % 2 === 0 ? 'is-chan-a' : 'is-chan-b', 'is-token');
      });
    }

    var PAD = 20;
    var tl = null;
    var played = false;

    function metrics() {
      var width = stage.clientWidth;
      var base = width / 9;
      return { width: width, base: base, pitch: width / 6, top: PAD, height: 4 * base + PAD * 2 };
    }

    function build() {
      var m = metrics();
      if (!m.width) return;
      if (tl) tl.kill();

      gsap.set(stage, { height: m.width });
      each(cells, function (cell) {
        gsap.set(cell, { width: m.base, height: m.base });
      });
      clearClasses();

      tl = gsap.timeline({ paused: true });
      tl.add(clearClasses, 0);
      tl.add(paintPatches, 0.35);
      tl.fromTo(cells,
        {
          x: function (index) { return coord(index).col * m.pitch; },
          y: function (index) { return coord(index).row * m.pitch; },
          scale: 1.5
        },
        {
          x: function (index) { return coord(index).patch * m.base; },
          y: function (index) { return m.top + coord(index).channel * m.base; },
          scale: 1,
          duration: 0.8,
          ease: 'power2.inOut',
          stagger: 0.006
        },
        1.0
      );
      tl.to(stage, { height: m.height, duration: 0.8, ease: 'power2.inOut' }, 1.0);
      tl.add(paintChannels, 1.9);
    }

    function finish() {
      var m = metrics();
      if (!m.width) return;
      gsap.set(stage, { height: m.height });
      paintChannels();
      each(cells, function (cell, index) {
        gsap.set(cell, {
          width: m.base,
          height: m.base,
          x: coord(index).patch * m.base,
          y: m.top + coord(index).channel * m.base,
          scale: 1
        });
      });
    }

    if (reduce) { finish(); return; }

    build();
    onEnter(figure, function () { played = true; tl.play(); });
    if (replay) {
      replay.addEventListener('click', function () { tl.restart(); });
    }
    window.addEventListener('resize', debounce(function () {
      build();
      if (played) finish();
    }, 200));
  })();
})();
