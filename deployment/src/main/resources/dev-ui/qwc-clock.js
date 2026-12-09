import { QwcHotReloadElement, html, css, nothing } from 'qwc-hot-reload-element';
import { JsonRpc } from 'jsonrpc';
import { notifier } from 'notifier';
import { connectionState } from 'connection-state';
import { RouterController } from 'router-controller';
import '@vaadin/button';
import '@vaadin/text-field';
import '@vaadin/icon';
import 'qui-badge';

const POLL_INTERVAL_MS = 1000;
// A poll that takes longer than this means the app is restarting or gone.
const POLL_TIMEOUT_MS = 3000;
// Requests sent while the app restarts can be dropped without a reply.
const ACTION_TIMEOUT_MS = 10000;
// Differences below this are clock jitter, not a moved clock.
const HIGHLIGHT_THRESHOLD_SECONDS = 60;

const SECONDS_PER_DAY = 86400;
const SECONDS_PER_YEAR = 31556952; // 365.2425 days
const SECONDS_PER_MONTH = SECONDS_PER_YEAR / 12;

const FORWARD_CHIPS = [
    { label: '+1 min', toast: '1 min', duration: 'PT1M' },
    { label: '+1 h', toast: '1 h', duration: 'PT1H' },
    { label: '+1 day', toast: '1 day', duration: 'P1D' },
    { label: '+7 days', toast: '7 days', duration: 'P7D' },
    { label: '+30 days', toast: '30 days', duration: 'P30D' },
];

const startOfUtcDay = (date, addDays = 0) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + addDays));

const TRAVEL_CHIPS = [
    { label: 'Start of today', target: (now) => startOfUtcDay(now) },
    { label: 'Tomorrow 00:00', target: (now) => startOfUtcDay(now, 1) },
    { label: 'Next month 1st', target: (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) },
];

const BEHAVIOUR = {
    system: 'Ticking — follows the host clock',
    zoned: 'Ticking — follows the host clock in the configured zone',
    offset: 'Ticking — follows the host clock shifted by the configured offset',
    tick: 'Ticking — follows the host clock in whole ticks of the configured duration',
    fixed: 'Frozen — set by configuration',
    adjustable: 'Frozen — moves only when you change it',
};

// Mirrors java.time.Duration.parse: [-]PnDTnHnMn.nS, each part optionally signed.
const DURATION_PATTERN = /^[-+]?P(?:[-+]?\d+D)?(?:T(?:[-+]?\d+H)?(?:[-+]?\d+M)?(?:[-+]?\d+(?:[.,]\d{0,9})?S)?)?$/i;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?Z$/;

const DURATION_HINT = 'ISO-8601 duration: PT90M, PT2H, P3D. Negative values like -PT1H move back.';
const DURATION_ERROR = 'Use an ISO-8601 duration, e.g. PT90M, PT2H, P3D, or -PT1H.';
const INSTANT_HINT = 'ISO-8601 instant in UTC, e.g. 2027-01-01T00:00:00Z.';
const INSTANT_ERROR = 'Use an ISO-8601 instant in UTC, e.g. 2027-01-01T00:00:00Z.';

const isValidDuration = (value) => {
    const v = value.trim();
    return DURATION_PATTERN.test(v) && /\d/.test(v) && !/T$/i.test(v);
};

const isValidInstant = (value) => {
    const v = value.trim();
    if (!INSTANT_PATTERN.test(v)) {
        return false;
    }
    const parsed = new Date(v);
    // Date rolls over impossible days (2027-02-30); the round trip catches that.
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v.slice(0, 10);
};

const toSeconds = (iso) => iso.replace(/\.\d+Z$/, 'Z');

const escapeHtml = (text) => String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const pad = (n) => String(n).padStart(2, '0');

const formatMagnitude = (abs) => {
    if (abs >= SECONDS_PER_YEAR) {
        const years = Math.floor(abs / SECONDS_PER_YEAR);
        const months = Math.floor((abs - years * SECONDS_PER_YEAR) / SECONDS_PER_MONTH);
        return months > 0 ? `${years}y ${months}m` : `${years}y`;
    }
    const days = Math.floor(abs / SECONDS_PER_DAY);
    const rest = abs % SECONDS_PER_DAY;
    const hms = `${pad(Math.floor(rest / 3600))}:${pad(Math.floor((rest % 3600) / 60))}:${pad(rest % 60)}`;
    if (days > 0) {
        return `${days}d ${hms}`;
    }
    return abs >= 60 ? hms : `${abs}s`;
};

const formatDifference = (seconds) => {
    if (seconds === 0) {
        return '0s (same as system)';
    }
    const text = formatMagnitude(Math.abs(seconds));
    return seconds > 0 ? `+${text} ahead of system` : `${text} behind system`;
};

// The Dev UI prefixes server errors with "Method [namespace_method] failed: ".
class TimeoutError extends Error {}

const withTimeout = (promise, ms, message) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(message)), ms);
    promise.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (err) => { clearTimeout(timer); reject(err); });
});

const errorMessage = (err) => String(err?.error?.message ?? err?.message ?? 'The request failed.')
    .replace(/^Method \[[^\]]*\] failed: /, '');

/**
 * Dev UI page of quarkus-clock: shows the injected Clock and, for the adjustable clock,
 * lets the developer move it.
 */
export class QwcClock extends QwcHotReloadElement {

    jsonRpc = new JsonRpc(this);

    static styles = css`
        :host {
            display: flex;
            flex-direction: column;
            gap: var(--lumo-space-m);
            padding: var(--lumo-space-m) var(--lumo-space-l);
            max-width: 960px;
            container-type: inline-size;
        }
        .panel {
            border: 1px solid var(--lumo-contrast-10pct);
            border-radius: var(--lumo-border-radius-l);
            background: var(--lumo-base-color);
            padding: var(--lumo-space-l);
            transition: opacity 0.2s;
        }
        .panel.offline {
            opacity: 0.5;
        }
        h3 {
            margin: 0 0 var(--lumo-space-s);
            font-size: var(--lumo-font-size-s);
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--lumo-secondary-text-color);
        }
        .status-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: var(--lumo-space-xs) var(--lumo-space-m);
            color: var(--lumo-secondary-text-color);
        }
        .waiting {
            color: var(--lumo-warning-text-color, var(--lumo-secondary-text-color));
            font-weight: 600;
        }
        .state-error {
            color: var(--lumo-error-text-color);
            font-weight: 600;
        }
        .now {
            font-family: var(--lumo-font-family-monospace, ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
            font-size: 30px;
            font-weight: 600;
            margin: var(--lumo-space-m) 0 var(--lumo-space-xs);
            overflow-wrap: anywhere;
        }
        .meta {
            display: grid;
            grid-template-columns: max-content 1fr;
            gap: var(--lumo-space-xs) var(--lumo-space-m);
            margin: var(--lumo-space-s) 0 0;
            color: var(--lumo-secondary-text-color);
        }
        .meta dt {
            color: var(--lumo-tertiary-text-color);
        }
        .meta dd {
            margin: 0;
            font-family: var(--lumo-font-family-monospace, ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
            overflow-wrap: anywhere;
        }
        .drift {
            font-weight: 600;
            color: var(--lumo-body-text-color);
        }
        .drift.ahead {
            color: var(--lumo-primary-text-color);
        }
        .grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: var(--lumo-space-l);
        }
        .ctl > label {
            display: block;
            font-weight: 600;
            margin-bottom: var(--lumo-space-xs);
        }
        .chips {
            display: flex;
            flex-wrap: wrap;
            gap: var(--lumo-space-s);
            margin-bottom: var(--lumo-space-s);
        }
        .inrow {
            display: flex;
            align-items: flex-start;
            gap: var(--lumo-space-s);
        }
        .inrow vaadin-text-field {
            flex: 1;
            min-width: 0;
            padding-top: 0;
        }
        .reset {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: var(--lumo-space-s);
            border-top: 1px solid var(--lumo-contrast-10pct);
            margin-top: var(--lumo-space-l);
            padding-top: var(--lumo-space-l);
            color: var(--lumo-secondary-text-color);
        }
        .footnote {
            margin: 0;
            color: var(--lumo-tertiary-text-color);
            font-size: var(--lumo-font-size-s);
        }
        .callout {
            display: flex;
            gap: var(--lumo-space-m);
            align-items: flex-start;
            padding: var(--lumo-space-m);
            border-radius: var(--lumo-border-radius-m);
            background: var(--lumo-warning-color-10pct, var(--lumo-contrast-5pct));
            color: var(--lumo-body-text-color);
        }
        .callout vaadin-icon {
            color: var(--lumo-warning-text-color, var(--lumo-secondary-text-color));
            flex-shrink: 0;
        }
        .callout code {
            background: var(--lumo-contrast-10pct);
            padding: 1px 5px;
            border-radius: 4px;
        }
        .callout a {
            display: inline-block;
            margin-top: var(--lumo-space-xs);
            color: var(--lumo-primary-text-color);
            font-weight: 600;
        }
        .spin {
            animation: spin 1s linear infinite;
        }
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .sr-only {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap;
        }
        @container (max-width: 720px) {
            .grid {
                grid-template-columns: 1fr;
            }
            .now {
                font-size: 22px;
            }
            .reset {
                flex-direction: column;
                align-items: stretch;
            }
            .meta {
                grid-template-columns: 1fr;
                gap: 0;
            }
            .meta dd {
                margin-bottom: var(--lumo-space-s);
            }
        }
        @container (max-width: 480px) {
            :host {
                padding: var(--lumo-space-s);
            }
            .panel {
                padding: var(--lumo-space-m);
            }
        }
    `;

    static properties = {
        _state: { state: true },
        _offline: { state: true },
        _stateError: { state: true },
        _busy: { state: true },
        _duration: { state: true },
        _durationError: { state: true },
        _instant: { state: true },
        _instantError: { state: true },
        _announcement: { state: true },
    };

    constructor() {
        super();
        this._state = null;
        this._offline = false;
        this._stateError = null;
        this._busy = null;
        this._duration = '';
        this._durationError = false;
        this._instant = '';
        this._instantError = false;
        this._instantEdited = false;
        this._announcement = '';
        this._pollInFlight = false;
        this._pollSeq = 0;
        this._appliedSeq = 0;
        this._timer = null;
        this._onVisibilityChange = () => this._syncPolling();
    }

    connectedCallback() {
        super.connectedCallback();
        document.addEventListener('visibilitychange', this._onVisibilityChange);
        this._refresh();
        this._syncPolling();
    }

    disconnectedCallback() {
        document.removeEventListener('visibilitychange', this._onVisibilityChange);
        this._stopPolling();
        super.disconnectedCallback();
    }

    hotReload() {
        this._refresh();
    }

    _connectionStateChange() {
        if (connectionState.current.isConnected) {
            this.hotReload();
        } else {
            this._offline = true;
        }
    }

    _syncPolling() {
        if (document.visibilityState === 'visible') {
            if (!this._timer) {
                this._timer = setInterval(() => this._refresh(), POLL_INTERVAL_MS);
                this._refresh();
            }
        } else {
            this._stopPolling();
        }
    }

    _stopPolling() {
        clearInterval(this._timer);
        this._timer = null;
    }

    async _refresh() {
        // Requests sent while the socket is down only queue up; reconnecting calls hotReload().
        if (this._pollInFlight || !connectionState.current.isConnected) {
            return;
        }
        const seq = ++this._pollSeq;
        this._pollInFlight = true;
        try {
            const response = await withTimeout(this.jsonRpc.getState(), POLL_TIMEOUT_MS, 'getState timed out');
            // A poll abandoned after a timeout can still answer later; never let it overwrite newer state.
            if (seq > this._appliedSeq) {
                this._appliedSeq = seq;
                this._applyState(response.result);
            }
            this._offline = false;
            this._stateError = null;
        } catch (err) {
            // A timeout means the app is away; an error reply means it is up but cannot build the clock.
            if (err instanceof TimeoutError) {
                this._offline = true;
            } else {
                this._offline = false;
                this._stateError = errorMessage(err);
            }
        } finally {
            this._pollInFlight = false;
        }
    }

    _applyState(state) {
        this._state = state;
        if (!this._instantEdited) {
            this._instant = toSeconds(state.instant);
            this._instantError = false;
        }
    }

    async _run(key, call, describe) {
        if (this._busy) {
            return;
        }
        this._busy = key;
        try {
            const response = await withTimeout(call(), ACTION_TIMEOUT_MS,
                'The application did not respond. Try again once it is back.');
            const state = response.result;
            this._appliedSeq = ++this._pollSeq;
            this._instantEdited = false;
            this._applyState(state);
            const message = describe(toSeconds(state.instant));
            notifier.showInfoMessage(message);
            this._announcement = message.replace(/<[^>]+>/g, '');
            return true;
        } catch (err) {
            notifier.showErrorMessage(escapeHtml(errorMessage(err)));
            this._refresh();
            return false;
        } finally {
            this._busy = null;
        }
    }

    _forwardChip(chip) {
        this._run(chip.label, () => this.jsonRpc.forward({ duration: chip.duration }),
            (instant) => `Moved forward <b>${escapeHtml(chip.toast)}</b> → ${instant}`);
    }

    async _forwardCustom() {
        const duration = this._duration.trim();
        if (!isValidDuration(duration)) {
            this._durationError = true;
            return;
        }
        const back = duration.startsWith('-');
        const shown = escapeHtml(back ? duration.slice(1) : duration);
        const ok = await this._run('forward', () => this.jsonRpc.forward({ duration }),
            (instant) => `${back ? 'Moved back' : 'Moved forward'} <b>${shown}</b> → ${instant}`);
        if (ok) {
            this._duration = '';
        }
    }

    _travelChip(chip) {
        const target = chip.target(new Date(this._state.instant));
        if (Number.isNaN(target.getTime())) {
            notifier.showErrorMessage('The current clock instant is outside the range this page can compute from.');
            return;
        }
        const instant = toSeconds(target.toISOString());
        this._run(chip.label, () => this.jsonRpc.travelTo({ instant }),
            (now) => `Travelled to <b>${now}</b>`);
    }

    _travelCustom() {
        const instant = this._instant.trim();
        if (!isValidInstant(instant)) {
            this._instantError = true;
            return;
        }
        this._run('travel', () => this.jsonRpc.travelTo({ instant }),
            (now) => `Travelled to <b>${now}</b>`);
    }

    _reset() {
        this._run('reset', () => this.jsonRpc.reset(),
            (now) => `Reset to system time → ${now}`);
    }

    _onDurationInput(e) {
        this._duration = e.target.value;
        this._durationError = this._duration.trim() !== '' && !isValidDuration(this._duration);
    }

    _onInstantInput(e) {
        this._instant = e.target.value;
        this._instantEdited = true;
        this._instantError = !isValidInstant(this._instant);
    }

    _onEnter(e, submit) {
        if (e.key === 'Enter') {
            submit();
        }
    }

    render() {
        if (!this._state) {
            return html`<div class="panel">${this._stateError
                ? html`<span class="state-error">Cannot read the clock: ${this._stateError}</span>`
                : 'Loading the clock state…'}</div>`;
        }
        return html`
            ${this._renderState()}
            ${this._state.adjustable ? this._renderControls() : this._renderReadOnly()}
            <div class="sr-only" role="status" aria-live="polite">${this._announcement}</div>
        `;
    }

    _renderBadge(type, label) {
        // qui-badge reads its level only when attached, so each type gets its own element.
        switch (type) {
            case 'system':
            case 'zoned':
            case 'offset':
            case 'tick':
                return html`<qui-badge level="success" pill><span>${label}</span></qui-badge>`;
            case 'fixed':
                return html`<qui-badge level="contrast" pill><span>${label}</span></qui-badge>`;
            default:
                return html`<qui-badge pill><span>${label}</span></qui-badge>`;
        }
    }

    _renderState() {
        const s = this._state;
        const highlighted = Math.abs(s.differenceSeconds) >= HIGHLIGHT_THRESHOLD_SECONDS;
        const driftClass = highlighted ? (s.differenceSeconds > 0 ? 'drift ahead' : 'drift') : '';
        return html`
            <section class="panel ${this._offline || this._stateError ? 'offline' : ''}" aria-busy="${this._offline}">
                <h3>Current state</h3>
                <div class="status-row">
                    ${this._renderBadge(s.type, s.typeLabel)}
                    <span>Zone ${s.zone}</span>
                    <span>${BEHAVIOUR[s.type] ?? ''}</span>
                    ${this._offline ? html`<span class="waiting">Waiting for the application…</span>` : nothing}
                    ${this._stateError ? html`<span class="state-error">Cannot read the clock: ${this._stateError}</span>` : nothing}
                </div>
                <div class="now">${toSeconds(s.instant)}</div>
                <dl class="meta">
                    <dt>System time</dt><dd>${toSeconds(s.systemInstant)}</dd>
                    <dt>Difference</dt><dd><span class="${driftClass}">${formatDifference(s.differenceSeconds)}</span></dd>
                    ${s.type === 'fixed' && s.fixedInstant
                        ? html`<dt>Configured</dt><dd>quarkus.clock.fixed-instant=${s.fixedInstant}</dd>`
                        : nothing}
                </dl>
            </section>`;
    }

    _renderButtonContent(key, label, icon) {
        if (this._busy === key) {
            return html`<vaadin-icon slot="prefix" class="spin" icon="font-awesome-solid:spinner"></vaadin-icon>${label}`;
        }
        return icon ? html`<vaadin-icon slot="prefix" icon="${icon}"></vaadin-icon>${label}` : label;
    }

    _renderControls() {
        const disabled = this._busy !== null || this._offline || this._stateError !== null;
        const durationValid = isValidDuration(this._duration);
        const instantValid = isValidInstant(this._instant);
        return html`
            <section class="panel ${this._offline ? 'offline' : ''}">
                <h3>Adjust the clock</h3>
                <div class="grid">
                    <div class="ctl">
                        <label id="forward-label">Move forward</label>
                        <div class="chips">
                            ${FORWARD_CHIPS.map((chip) => html`
                                <vaadin-button theme="small contrast" ?disabled=${disabled}
                                    @click=${() => this._forwardChip(chip)}>${this._renderButtonContent(chip.label, chip.label)}</vaadin-button>`)}
                        </div>
                        <div class="inrow">
                            <vaadin-text-field
                                aria-labelledby="forward-label"
                                placeholder="PT90M"
                                .value=${this._duration}
                                ?invalid=${this._durationError}
                                error-message=${DURATION_ERROR}
                                helper-text=${this._durationError ? '' : DURATION_HINT}
                                ?disabled=${disabled}
                                @input=${(e) => this._onDurationInput(e)}
                                @blur=${(e) => this._onDurationInput(e)}
                                @keydown=${(e) => this._onEnter(e, () => this._forwardCustom())}></vaadin-text-field>
                            <vaadin-button theme="primary" ?disabled=${disabled || !durationValid}
                                @click=${() => this._forwardCustom()}>${this._renderButtonContent('forward', 'Forward')}</vaadin-button>
                        </div>
                    </div>
                    <div class="ctl">
                        <label id="travel-label">Travel to</label>
                        <div class="chips">
                            ${TRAVEL_CHIPS.map((chip) => html`
                                <vaadin-button theme="small contrast" ?disabled=${disabled}
                                    @click=${() => this._travelChip(chip)}>${this._renderButtonContent(chip.label, chip.label)}</vaadin-button>`)}
                        </div>
                        <div class="inrow">
                            <vaadin-text-field
                                aria-labelledby="travel-label"
                                .value=${this._instant}
                                ?invalid=${this._instantError}
                                error-message=${INSTANT_ERROR}
                                helper-text=${this._instantError ? '' : INSTANT_HINT}
                                ?disabled=${disabled}
                                @input=${(e) => this._onInstantInput(e)}
                                @blur=${(e) => this._onInstantInput(e)}
                                @keydown=${(e) => this._onEnter(e, () => this._travelCustom())}></vaadin-text-field>
                            <vaadin-button theme="primary" ?disabled=${disabled || !instantValid}
                                @click=${() => this._travelCustom()}>${this._renderButtonContent('travel', 'Travel')}</vaadin-button>
                        </div>
                    </div>
                </div>
                <div class="reset">
                    <span>Return the clock to the current system time.</span>
                    <vaadin-button ?disabled=${disabled} @click=${() => this._reset()}>
                        ${this._renderButtonContent('reset', 'Reset to now', 'font-awesome-solid:rotate-left')}
                    </vaadin-button>
                </div>
            </section>
            <p class="footnote">Changes apply to the running app immediately. A hot reload or restart recreates the clock and discards them.</p>`;
    }

    _renderReadOnly() {
        const configUrl = `${RouterController.getBasePath()}/configuration-form-editor?filter=quarkus.clock`;
        return html`
            <section class="panel ${this._offline ? 'offline' : ''}">
                <h3>Adjust the clock</h3>
                <div class="callout">
                    <vaadin-icon icon="font-awesome-solid:lock"></vaadin-icon>
                    <div>
                        The <b>${this._state.type}</b> clock is read-only. To move time from this page, set
                        <code>quarkus.clock.type=adjustable</code> (for example in <code>%dev</code>).
                        <br><a href="${configUrl}">Open in Configuration editor →</a>
                    </div>
                </div>
            </section>`;
    }
}
customElements.define('qwc-clock', QwcClock);
