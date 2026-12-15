/* Matthieu Greiner, portfolio runtime
   Springs, i18n, theme, the intro and scroll reveals. */
(() => {
    'use strict';

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* ───────── Springs (damping ratio + response, interruptible, velocity-aware) ───────── */

    const active = new Set();
    let lastTime = 0;
    let rafId = 0;

    function tick(now) {
        const dt = Math.min((now - lastTime) / 1000, 1 / 30);
        lastTime = now;
        for (const spring of [...active]) spring.step(dt);
        rafId = active.size ? requestAnimationFrame(tick) : 0;
    }

    class Spring {
        constructor(value = 0, { response = 0.4, damping = 1 } = {}) {
            this.x = value;
            this.v = 0;
            this.target = value;
            this.response = response;
            this.damping = damping;
            this.onUpdate = null;
            this.onSettle = null;
        }

        get running() {
            return active.has(this);
        }

        set(value) {
            this.stop();
            this.x = this.target = value;
            this.v = 0;
            this.onUpdate?.(this.x);
        }

        to(target, { velocity, response, damping } = {}) {
            if (velocity !== undefined) this.v = velocity;
            if (response !== undefined) this.response = response;
            if (damping !== undefined) this.damping = damping;
            this.target = target;
            if (!active.has(this)) {
                active.add(this);
                if (!rafId) {
                    lastTime = performance.now();
                    rafId = requestAnimationFrame(tick);
                }
            }
        }

        stop() {
            active.delete(this);
        }

        step(dt) {
            const omega = (2 * Math.PI) / this.response;
            const stiffness = omega * omega;
            const drag = 2 * this.damping * omega;
            const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
            const h = dt / steps;
            for (let i = 0; i < steps; i++) {
                this.v += (-stiffness * (this.x - this.target) - drag * this.v) * h;
                this.x += this.v * h;
            }
            if (Math.abs(this.x - this.target) < 0.05 && Math.abs(this.v) < 1) {
                this.x = this.target;
                this.v = 0;
                active.delete(this);
                this.onUpdate?.(this.x);
                this.onSettle?.();
                return;
            }
            this.onUpdate?.(this.x);
        }
    }

    /* ───────── i18n (EN lives in the markup, FR in dictionaries) ───────── */

    const i18n = (() => {
        const fr = Object.create(null);
        const originals = new WeakMap();
        const listeners = [];
        const meta = { title: document.title, description: $('meta[name="description"]')?.content ?? '' };
        let lang = 'en';

        const remember = el => {
            if (!originals.has(el)) originals.set(el, { html: el.innerHTML, attrs: {} });
            return originals.get(el);
        };

        function apply(next, { persist = true } = {}) {
            lang = next === 'fr' ? 'fr' : 'en';
            document.documentElement.lang = lang;

            $$('[data-i18n]').forEach(el => {
                const saved = remember(el);
                const key = el.dataset.i18n;
                const value = lang === 'fr' && key in fr ? fr[key] : saved.html;
                if (el.innerHTML !== value) el.innerHTML = value;
            });

            $$('[data-i18n-attr]').forEach(el => {
                const saved = remember(el);
                el.dataset.i18nAttr.split(';').forEach(pair => {
                    const [attr, key] = pair.split(':').map(part => part.trim());
                    if (!attr || !key) return;
                    if (!(attr in saved.attrs)) saved.attrs[attr] = el.getAttribute(attr) ?? '';
                    el.setAttribute(attr, lang === 'fr' && key in fr ? fr[key] : saved.attrs[attr]);
                });
            });

            document.title = lang === 'fr' && fr.__title ? fr.__title : meta.title;
            const description = $('meta[name="description"]');
            if (description) description.content = lang === 'fr' && fr.__description ? fr.__description : meta.description;

            $$('.lang button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lang === lang)));
            $$('[data-cv]').forEach(link => link.setAttribute('href', lang === 'fr' ? 'Matthieu_Greiner_CV.pdf' : 'Matthieu_Greiner_Resume.pdf'));

            if (persist) {
                try { localStorage.setItem('portfolioLanguage', lang); } catch (error) { /* storage unavailable */ }
            }
            listeners.forEach(listener => listener(lang));
            document.documentElement.classList.remove('fr-pending');
        }

        function initial() {
            try {
                const stored = localStorage.getItem('portfolioLanguage');
                if (stored === 'fr' || stored === 'en') return stored;
            } catch (error) { /* storage unavailable */ }
            return (navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
        }

        return {
            register: dictionary => Object.assign(fr, dictionary),
            apply,
            initial,
            onChange: listener => listeners.push(listener),
            missing: () => {
                const keys = $$('[data-i18n]').map(el => el.dataset.i18n);
                $$('[data-i18n-attr]').forEach(el => el.dataset.i18nAttr.split(';').forEach(pair => keys.push(pair.split(':')[1]?.trim())));
                return [...new Set(keys.filter(key => key && !(key in fr)))];
            },
            get lang() { return lang; },
        };
    })();

    function registerBase() {
        i18n.register({
            skip: 'Aller au contenu',
            'nav-lang': 'Langue', 'nav-theme': 'Mode sombre', 'nav-font': 'Police lisible', 'nav-back': 'Retour',
            'foot-legal': '© 2026 Matthieu Greiner. HTML et CSS écrits à la main, hébergé sur GitHub Pages.',
        });
    }

    /* ───────── Theme ───────── */

    const theme = (() => {
        const colors = { light: '#fbfaf6', dark: '#0e0e0c' };
        const current = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

        function apply(next, { persist = true, animate = false } = {}) {
            const root = document.documentElement;
            const paint = () => {
                root.dataset.theme = next;
                $('meta[name="theme-color"]')?.setAttribute('content', colors[next]);
                $$('.theme-btn').forEach(button => button.setAttribute('aria-checked', String(next === 'dark')));
            };
            if (animate && !reducedMotion.matches && document.startViewTransition) {
                root.classList.add('theme-vt');
                document.startViewTransition(paint).finished.finally(() => root.classList.remove('theme-vt'));
            } else paint();
            if (persist) {
                try { localStorage.setItem('portfolioTheme', next); } catch (error) { /* storage unavailable */ }
            }
        }

        const system = window.matchMedia('(prefers-color-scheme: dark)');
        system.addEventListener('change', event => {
            let stored = null;
            try { stored = localStorage.getItem('portfolioTheme'); } catch (error) { /* storage unavailable */ }
            if (!stored) apply(event.matches ? 'dark' : 'light', { persist: false, animate: true });
        });

        return { apply, current };
    })();

    /* ───────── Bar: scroll edge, language, theme ───────── */

    function initBar() {
        const bar = $('.bar');
        if (!bar) return;

        const updateScrolled = () => bar.classList.toggle('scrolled', window.scrollY > 8);
        window.addEventListener('scroll', updateScrolled, { passive: true });
        updateScrolled();

        const lang = $('.lang', bar);
        const thumb = $('.lang-thumb', lang ?? bar);
        const thumbX = new Spring(0, { response: 0.38 });
        const thumbW = new Spring(0, { response: 0.38 });
        if (thumb) {
            thumbX.onUpdate = x => { thumb.style.transform = `translate3d(${x}px,0,0)`; };
            thumbW.onUpdate = w => { thumb.style.width = `${w}px`; };
        }

        function placeThumb(animate) {
            if (!thumb) return;
            const pressed = $('button[aria-pressed="true"]', lang);
            if (!pressed) return;
            if (animate && !reducedMotion.matches) {
                thumbX.to(pressed.offsetLeft);
                thumbW.to(pressed.offsetWidth);
            } else {
                thumbX.set(pressed.offsetLeft);
                thumbW.set(pressed.offsetWidth);
            }
        }

        $$('button[data-lang]', lang ?? bar).forEach(button => {
            button.addEventListener('click', () => {
                if (i18n.lang === button.dataset.lang) return;
                i18n.apply(button.dataset.lang);
                placeThumb(true);
            });
        });

        i18n.onChange(() => requestAnimationFrame(() => placeThumb(false)));
        window.addEventListener('resize', () => placeThumb(false), { passive: true });
        document.fonts?.ready.then(() => placeThumb(false));
        placeThumb(false);

        $$('.theme-btn').forEach(button => {
            button.addEventListener('click', () => theme.apply(theme.current() === 'dark' ? 'light' : 'dark', { animate: true }));
        });

        $$('.font-btn').forEach(button => {
            button.setAttribute('aria-pressed', String(document.documentElement.classList.contains('readable')));
            button.addEventListener('click', () => {
                const on = document.documentElement.classList.toggle('readable');
                button.setAttribute('aria-pressed', String(on));
                try { localStorage.setItem('portfolioReadable', on ? '1' : '0'); } catch (error) { /* storage unavailable */ }
            });
        });
    }

    /* ───────── Scroll reveal ───────── */

    function initReveal() {
        $$('[data-stagger]').forEach(parent => {
            [...parent.children].forEach((child, index) => {
                child.classList.add('reveal');
                child.style.setProperty('--i', index);
            });
        });
        const items = $$('.reveal, .rule');
        if (!('IntersectionObserver' in window)) { items.forEach(item => item.classList.add('in')); return; }
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('in');
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
        items.forEach(item => observer.observe(item));
    }

    function initLab() {
        const lab = $('#lab');
        if (!lab) return;
        $('.lab-next', lab).addEventListener('click', () => { lab.dataset.step = (Number(lab.dataset.step) + 1) % 3; });
    }

    /* ───────── Intro ───────── */

    function initIntro() {
        const root = document.documentElement;
        const intro = $('#intro');
        if (!intro || !root.classList.contains('intro-on')) return;
        try { sessionStorage.setItem('portfolioIntro', '1'); } catch (error) { /* storage unavailable */ }

        let index = 0;
        $$('.intro-word', intro).forEach(word => {
            const text = word.dataset.text;
            word.textContent = '';
            [...text].forEach(char => {
                const span = document.createElement('span');
                span.className = 'intro-ch';
                span.style.setProperty('--i', index++);
                span.textContent = char === ' ' ? '\u00a0' : char;
                word.append(span);
            });
        });

        const count = $('.intro-count', intro);
        const bar = $('.intro-bar i', intro);
        const duration = 950;
        const start = performance.now() + 250;
        let done = false;

        function finish() {
            if (done) return;
            done = true;
            intro.classList.add('intro-out');
            setTimeout(() => root.classList.add('intro-release'), 280);
            setTimeout(() => root.classList.remove('intro-on', 'intro-release'), 760);
        }

        function tick(now) {
            if (done) return;
            const t = Math.min(Math.max((now - start) / duration, 0), 1);
            const eased = 1 - Math.pow(1 - t, 3);
            count.textContent = String(Math.round(eased * 100)).padStart(3, '0');
            bar.style.transform = `scaleX(${eased})`;
            if (t < 1) requestAnimationFrame(tick);
            else setTimeout(finish, 160);
        }

        requestAnimationFrame(tick);
        intro.addEventListener('pointerdown', finish);
        window.addEventListener('keydown', finish, { once: true });
    }

    /* ───────── Boot ───────── */

    function boot() {
        document.documentElement.classList.add('js');
        initIntro();
        registerBase();
        theme.apply(theme.current(), { persist: false });
        initBar();
        initReveal();
        initLab();
        i18n.apply(i18n.initial(), { persist: false });
    }

    window.Site = { Spring, i18n, theme, $, $$ };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
