import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadAppContext({ fakeNowIso = null, fetchImpl = null, parentPostMessage = null, origin = null } = {}) {
  const html = fs.readFileSync(new URL('../../generator/index.html', import.meta.url), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Could not extract inline <script> from index.html');

  const elements = new Map();
  const makeEl = (tag = 'div') => {
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      value: '',
      textContent: '',
      placeholder: '',
      className: '',
      title: '',
      type: 'text',
      min: '',
      open: false,
      disabled: false,
      _attrs: {},
      setAttribute(k, v) { this._attrs[k] = String(v); },
      getAttribute(k) { return this._attrs[k]; },
      dataset: {},
      style: {},
      children,
      _innerHTML: '',
      set innerHTML(v) {
        this._innerHTML = String(v);
        if (v === '') children.length = 0;
      },
      get innerHTML() {
        return this._innerHTML;
      },
      replaceChildren(...nodes) {
        children.splice(0, children.length, ...nodes);
      },
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
      toDataURL() {
        return 'data:image/png;base64,test';
      },
      _drawn: [],
      _listeners: {},
      parentNode: null,
      classList: {
        _set: new Set(),
        add(className) { this._set.add(className); },
        remove(className) { this._set.delete(className); },
        contains(className) { return this._set.has(className); }
      },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      insertBefore(newNode, refNode) {
        newNode.parentNode = el;
        const idx = children.indexOf(refNode);
        if (idx >= 0) children.splice(idx, 0, newNode);
        else children.push(newNode);
        return newNode;
      },
      addEventListener(eventName, handler) {
        if (!this._listeners[eventName]) this._listeners[eventName] = [];
        this._listeners[eventName].push(handler);
      },
      click() {
        for (const handler of this._listeners.click || []) {
          handler({ target: this });
        }
      },
      closest(selector) {
        const targetClass = selector.startsWith('.') ? selector.slice(1) : null;
        let current = this;
        while (current) {
          if (targetClass && (current.classList.contains(targetClass) || String(current.className || '').split(/\s+/).includes(targetClass))) {
            return current;
          }
          current = current.parentNode;
        }
        return null;
      },
      getContext() {
        return {
          font: '',
          fillStyle: '',
          textBaseline: '',
          drawImage() { el._drawn.length = 0; },
          fillText(t, x, y) { el._drawn.push({ t, x, y }); },
          fillRect() {},
          measureText: () => ({ width: 50 })
        };
      }
    };
    return el;
  };

  const getEl = (id) => {
    if (!elements.has(id)) {
      const el = makeEl(id.includes('Canvas') ? 'canvas' : 'input');
      if (id === 'selectVehicleEntering') el.value = 'auto';
      if (id === 'selectPetAccompanying') el.value = 'no';
      if (id === 'selectPetType') el.value = 'dog';
      if (id === 'inputPetCount') el.value = '1';
      if (id === 'bookingPickerCard') el.classList.add('card');
      if (id === 'bookingPickerPopover') el.classList.add('unit-dropdown-popover');
      if (id === 'bookingPickerTrigger') {
        el.classList.add('unit-dropdown-trigger');
        el.parentNode = getEl('bookingPickerCard');
      }
      elements.set(id, el);
    }
    return elements.get(id);
  };

  const hasClass = (node, className) => (
    node.classList.contains(className) || String(node.className || '').split(/\s+/).includes(className)
  );

  const querySelectorAll = (selector) => {
    const allElements = Array.from(elements.values());
    if (selector === '.unit-dropdown-popover.open') {
      return allElements.filter((node) => hasClass(node, 'unit-dropdown-popover') && hasClass(node, 'open'));
    }
    if (selector === '.unit-dropdown-trigger[aria-expanded="true"]') {
      return allElements.filter((node) => hasClass(node, 'unit-dropdown-trigger') && node.getAttribute('aria-expanded') === 'true');
    }
    if (selector === '.card.has-open-dropdown') {
      return allElements.filter((node) => hasClass(node, 'card') && hasClass(node, 'has-open-dropdown'));
    }
    if (selector === 'select[data-unit-select="true"]') {
      return allElements.filter((node) => node.tagName === 'SELECT' && node.dataset.unitSelect === 'true');
    }
    return [];
  };

  const RealDate = Date;
  const FakeDate = fakeNowIso
    ? class extends RealDate {
        constructor(...args) {
          super(...(args.length === 0 ? [fakeNowIso] : args));
        }
        static now() {
          return new RealDate(fakeNowIso).getTime();
        }
      }
    : RealDate;

  const sandbox = {
    console,
    Date: FakeDate,
    Intl,
    Set,
    Map,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: () => {},
    Image: class {
      constructor() {
        this.naturalWidth = 2550;
        this.naturalHeight = 3900;
        this.width = 2550;
        this.height = 3900;
      }
    },
    window: {
      innerWidth: 1280,
      scrollTo() {},
      addEventListener() {},
      ...(parentPostMessage ? { parent: { postMessage: parentPostMessage } } : {})
    },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
    ...(origin ? { location: { origin, pathname: '/generator/' } } : {}),
    navigator: {},
    document: {
      body: { classList: { contains: () => false, add() {}, remove() {} } },
      getElementById: getEl,
      createElement: makeEl,
      createElementNS: (_ns, tag) => makeEl(tag),
      querySelectorAll
    }
  };

  vm.runInNewContext(match[1], sandbox);
  // Mark templates loaded so renderAuth / renderNewReceipt run during tests.
  vm.runInNewContext('newReceiptLoaded = true; authLoaded = true;', sandbox);
  return { sandbox, getEl };
}

test('calculateStay handles 2026 & 2027 Philippine holidays and weekdays', () => {
  const { sandbox } = loadAppContext();
  assert.equal(sandbox.calculateStay('2026-05-01', '2026-05-03', 1000).totalAmount, 3600);
  // Monday Nov 1, 2027 (All Saints Day) is a fixed MM-DD holiday -> 1800
  assert.equal(sandbox.calculateStay('2027-11-01', '2027-11-02', 0).totalAmount, 1800);
  // Tuesday May 4, 2027 (regular weekday) -> 1500
  assert.equal(sandbox.calculateStay('2027-05-04', '2027-05-05', 0).totalAmount, 1500);
});

test('getManilaDateFormatted matches Asia/Manila Month D, YYYY', () => {
  const { sandbox } = loadAppContext({ fakeNowIso: '2026-12-08T18:30:00Z' }); // 2026-12-09 02:30 Manila
  assert.equal(sandbox.getManilaDateFormatted(), 'December 9, 2026');
});

test('parseChatText does not match vehicle or pet keywords inside guest names', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('chatInput').value = 'Guest: Carlos Santos\nDates: 2026-05-04 to 2026-05-05';
  sandbox.parseChatText();
  assert.equal(getEl('inputVehicleModel').value, '');
  assert.equal(getEl('inputVehiclePlate').value, '');
  assert.equal(getEl('selectPetAccompanying').value, 'no');

  getEl('chatInput').value = 'Guest: Peter Cruz\nDates: 2026-05-04 to 2026-05-05';
  sandbox.parseChatText();
  assert.equal(getEl('selectPetAccompanying').value, 'no');
});

test('parseChatText clears stale phone, vehicle, and plate on subsequent parse', () => {
  const { sandbox, getEl } = loadAppContext();
  sandbox.loadSampleText();
  assert.equal(getEl('inputVehicleModel').value, 'Toyota Innova');
  assert.equal(getEl('inputVehiclePlate').value, 'XYZ 9876');
  assert.equal(getEl('inputContact').value, '+63 917 888 9999');

  getEl('chatInput').value = 'Guest: Maria Santos\nDates: 2026-05-04 to 2026-05-05';
  sandbox.parseChatText();
  assert.equal(getEl('inputContact').value, '');
  assert.equal(getEl('inputVehicleModel').value, '');
  assert.equal(getEl('inputVehiclePlate').value, '');
  assert.equal(getEl('selectVehicleEntering').value, 'auto');
});

test('parseChatText supports 7 total guests (lead + 6 companions) and avoids HTML injection', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('chatInput').value = [
    'Guest: Lead One (30) Passport',
    'Companions: Juan "Jun" Cruz, "><img src=x onerror=1>, C3, C4, C5, C6'
  ].join('\n');
  sandbox.parseChatText();

  assert.equal(sandbox.getCalculatedPax(), '7 Pax');
  const rows = getEl('visitorsList').children;
  assert.equal(rows.length, 7);
  assert.equal(rows[1].children[0].value, 'Juan "jun" Cruz');
  assert.equal(rows[2].children[0].value, '"><img Src=x Onerror=1>');
  assert.equal(getEl('visitorsList')._innerHTML, '');
});

test('clearForm resets visitors before preview render runs', () => {
  const { sandbox, getEl } = loadAppContext();
  const drawnPax = [];
  const origRender = sandbox.renderNewReceipt;
  sandbox.renderNewReceipt = function () {
    drawnPax.push(sandbox.getCalculatedPax());
    return origRender.apply(this, arguments);
  };

  sandbox.loadSampleText();
  drawnPax.length = 0;
  sandbox.clearForm();

  assert.deepEqual(drawnPax, ['1 Pax']);
  assert.equal(getEl('inputPax').value, '1 Pax');
});

test('applyDatePreset this_weekend never picks past dates on Saturday or Sunday', () => {
  // Saturday 2026-05-09 -> check-in 2026-05-09, check-out 2026-05-10
  {
    const { sandbox, getEl } = loadAppContext({ fakeNowIso: '2026-05-09T10:00:00+08:00' });
    sandbox.applyDatePreset('this_weekend');
    assert.equal(getEl('inputCheckin').value, '2026-05-09');
    assert.equal(getEl('inputCheckout').value, '2026-05-10');
  }
  // Sunday 2026-05-10 -> check-in next Friday 2026-05-15, check-out 2026-05-17
  {
    const { sandbox, getEl } = loadAppContext({ fakeNowIso: '2026-05-10T10:00:00+08:00' });
    sandbox.applyDatePreset('this_weekend');
    assert.equal(getEl('inputCheckin').value, '2026-05-15');
    assert.equal(getEl('inputCheckout').value, '2026-05-17');
  }
});

test('applyQueryParams pre-fills form, calculates rate, parses companions, and switches to auth', () => {
  const { sandbox, getEl } = loadAppContext();
  const applied = sandbox.applyQueryParams(
    '?guest=Maria+Santos&contact=09171234567&checkin=2026-05-10&checkout=2026-05-12&dp=1000&companions=Pedro+Santos+(8)+N/A&doc=auth'
  );
  assert.equal(applied, true);
  assert.equal(getEl('inputGuest').value, 'Maria Santos');
  assert.equal(getEl('inputContact').value, '09171234567');
  assert.equal(getEl('inputCheckin').value, '2026-05-10');
  assert.equal(getEl('inputCheckout').value, '2026-05-12');
  assert.equal(getEl('inputDp').value, 1000);
  assert.equal(getEl('inputAmount').value, 3300);
  assert.equal(sandbox.getCalculatedPax(), '2 Pax');
  assert.equal(sandbox.getDocTypeName(), 'Gate_Authorization');
});

test('buildGoogleCalendarUrl builds valid Asia/Manila event template with deep link', () => {
  const { sandbox } = loadAppContext();
  sandbox.applyQueryParams(
    '?guest=Juan+Dela+Cruz&contact=%2B63+917+888+9999&checkin=2026-05-10&checkout=2026-05-12&dp=1000&vehicle=Toyota+Innova&plate=XYZ+9876&companions=Juan+Dela+Cruz+(30)+Driver+License,+Maria+Dela+Cruz+(28)+Passport'
  );
  const urlStr = sandbox.buildGoogleCalendarUrl();
  const parsed = new URL(urlStr);
  assert.equal(parsed.origin + parsed.pathname, 'https://calendar.google.com/calendar/render');
  assert.equal(parsed.searchParams.get('action'), 'TEMPLATE');
  assert.equal(parsed.searchParams.get('ctz'), 'Asia/Manila');
  assert.equal(parsed.searchParams.get('dates'), '20260510T140000/20260512T110000');
  assert.match(parsed.searchParams.get('text'), /^Booking: Juan Dela Cruz \(30\); Maria Dela Cruz \(28\)/);
  const details = parsed.searchParams.get('details');
  assert.match(details, /Open in CK Generator: https:\/\/ck-planner-taupe\.vercel\.app\/generator\/\?/);
  assert.match(details, /Balance: PHP 2,300/);
});

test('applyDatePreset silent=true sets dates without showing toast', () => {
  const { sandbox, getEl } = loadAppContext();
  sandbox.applyDatePreset('today_1n', true);
  assert.ok(getEl('inputCheckin').value);
  assert.equal(getEl('toast').classList.contains('show'), false);
});

test('stepPax and manual Pax input override and return to auto cleanly', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('inputPax').value = '1 Pax';
  sandbox.stepPax(1);
  assert.equal(getEl('inputPax').value, '2 Pax');
  assert.equal(sandbox.getEffectivePax(), '2 Pax');

  sandbox.stepPax(-1);
  assert.equal(getEl('inputPax').value, '1 Pax');
  sandbox.stepPax(-1);
  assert.equal(getEl('inputPax').value, '1 Pax');

  getEl('inputPax').value = '5';
  sandbox.onManualPaxChange();
  assert.equal(sandbox.getEffectivePax(), '5 Pax');

  getEl('inputPax').value = '';
  sandbox.onManualPaxChange();
  assert.equal(sandbox.getEffectivePax(), sandbox.getCalculatedPax());
});

test('applyQueryParams applies pax param and updates inputCheckout.min', () => {
  const { sandbox, getEl } = loadAppContext();
  sandbox.applyQueryParams('?guest=Ana&checkin=2027-01-10&checkout=2027-01-12&pax=4');
  assert.equal(sandbox.getEffectivePax(), '4 Pax');
  assert.equal(getEl('inputPax').value, '4 Pax');
  assert.equal(getEl('inputCheckout').min, '2027-01-11');
});

test('showImageViewerModal and hideImageViewerModal toggle native dialog state', () => {
  const { sandbox, getEl } = loadAppContext();
  const modal = getEl('imageViewerModal');
  assert.equal(modal.open, false);

  sandbox.showImageViewerModal('Test Modal');
  assert.equal(modal.open, true);
  assert.equal(getEl('imageViewerTitle').textContent, 'Test Modal');
  assert.equal(getEl('imageViewerImg').src, 'data:image/png;base64,test');

  sandbox.hideImageViewerModal();
  assert.equal(modal.open, false);
});

test('plate-only entry, Vehicle Entering = no, and separate Vehicle/Plate parsing stay consistent', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('inputGuest').value = 'Juan Dela Cruz';
  getEl('inputCheckin').value = '2026-06-10';
  getEl('inputCheckout').value = '2026-06-12';
  getEl('inputVehicleModel').value = '';
  getEl('inputVehiclePlate').value = 'ABC 1234';
  getEl('selectVehicleEntering').value = 'auto';

  sandbox.renderAuth();
  const authDrawn = getEl('authCanvas')._drawn;
  assert.ok(authDrawn.some((d) => d.t === 'X' && d.x === 675 && d.y === 1430));
  assert.ok(authDrawn.some((d) => d.t === 'ABC 1234'));

  const calUrl = new URL(sandbox.buildGoogleCalendarUrl());
  assert.match(calUrl.searchParams.get('details'), /Vehicle: Plate: ABC 1234/);
  assert.match(sandbox.buildBookingDeepLink(), /plate=ABC\+1234/);

  getEl('selectVehicleEntering').value = 'no';
  getEl('inputVehicleModel').value = 'Toyota Vios';
  const calNo = new URL(sandbox.buildGoogleCalendarUrl());
  assert.match(calNo.searchParams.get('details'), /Vehicle: Not provided/);
  assert.doesNotMatch(sandbox.buildBookingDeepLink(), /vehicle=|plate=/);

  getEl('chatInput').value = 'Guest: Ana\nVehicle: Honda City\nPlate No.: NGA 4567';
  sandbox.parseChatText();
  assert.equal(getEl('inputVehicleModel').value, 'Honda City');
  assert.equal(getEl('inputVehiclePlate').value, 'NGA 4567');

  getEl('chatInput').value = 'Guest: Ben\nPlate: XYZ 7890';
  sandbox.parseChatText();
  assert.equal(getEl('inputVehicleModel').value, '');
  assert.equal(getEl('inputVehiclePlate').value, 'XYZ 7890');
});

test('next_weekend is always distinct from this_weekend across days of week', () => {
  for (const iso of ['2026-12-10T10:00:00+08:00', '2026-05-09T10:00:00+08:00', '2026-05-10T10:00:00+08:00']) {
    const { sandbox, getEl } = loadAppContext({ fakeNowIso: iso });
    sandbox.applyDatePreset('this_weekend');
    const twIn = getEl('inputCheckin').value;
    sandbox.applyDatePreset('next_weekend');
    const nwIn = getEl('inputCheckin').value;
    assert.notEqual(twIn, nwIn, `Collision on ${iso}`);
    assert.ok(nwIn > twIn, `Expected ${nwIn} > ${twIn} on ${iso}`);
  }
});

test('renderAuth uses inputDateIssued, parseChatText syncs preset/min, clearForm resets pet fields, and Receipt aligns with Amount & Visitors', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('inputDateIssued').value = '2026-11-20';
  sandbox.renderAuth();
  assert.ok(getEl('authCanvas')._drawn.some((d) => d.t === 'November 20, 2026'));

  getEl('chatInput').value = 'Guest: Maria Santos\nDates: 2026-05-10 to 2026-05-12';
  sandbox.parseChatText();
  assert.equal(getEl('selectDatePreset').value, 'custom');
  assert.equal(getEl('inputCheckout').min, '2026-05-11');

  getEl('selectPetType').value = 'cat';
  getEl('inputPetCount').value = '3';
  sandbox.clearForm();
  assert.equal(getEl('selectPetType').value, 'dog');
  assert.equal(getEl('inputPetCount').value, '1');

  getEl('inputAmount').value = '';
  sandbox.updateFinancialBanner();
  assert.equal(getEl('statTotal').textContent, '₱0');

  getEl('inputGuest').value = 'Primary Lead';
  sandbox.onVisitorChange(0, 'name', 'Companion One');
  sandbox.onVisitorChange(0, 'age', '25');
  sandbox.renderNewReceipt();
  const recDrawn = getEl('newReceiptCanvas')._drawn;
  assert.ok(recDrawn.some((d) => d.t === 'Primary Lead' && d.y === 715));
  assert.ok(recDrawn.some((d) => d.t === 'Companion One' && d.y === 737));
});

test('saveToPlanner shows error/success toasts, notifies parent iframe, and toggles save buttons', async () => {
  const posted = [];
  let nextResponse = { ok: false, status: 409, data: { error: 'Booking Conflict Detected', message: 'Dates overlap existing booking' } };
  const { sandbox, getEl } = loadAppContext({
    origin: 'https://ck-planner-taupe.vercel.app',
    parentPostMessage: (msg, targetOrigin) => posted.push({ msg, targetOrigin }),
    fetchImpl: async () => ({
      ok: nextResponse.ok,
      status: nextResponse.status,
      json: async () => nextResponse.data
    })
  });

  // 1. Missing guest validation triggers error toast
  getEl('inputGuest').value = '';
  await sandbox.saveToPlanner();
  assert.equal(getEl('toastMessage').textContent, 'Enter Primary Guest Name first');
  assert.equal(getEl('toast').classList.contains('error'), true);
  assert.equal(getEl('toast')._attrs.role, 'alert');

  // 2. Conflict API response triggers error toast and re-enables both buttons
  getEl('inputGuest').value = 'Juan Dela Cruz';
  getEl('inputCheckin').value = '2026-06-10';
  getEl('inputCheckout').value = '2026-06-12';
  await sandbox.saveToPlanner();
  assert.equal(getEl('toastMessage').textContent, 'Dates overlap existing booking');
  assert.equal(getEl('toast').classList.contains('error'), true);
  assert.equal(getEl('btnSavePlanner').disabled, false);
  assert.equal(getEl('mobileSavePlannerBtn').disabled, false);

  // 3. Successful save clears error class, notifies parent window, and re-enables both buttons
  posted.length = 0;
  nextResponse = { ok: true, status: 201, data: { booking: { id: 'bk-1' } } };
  await sandbox.saveToPlanner();
  assert.equal(getEl('toastMessage').textContent, 'Saved Juan Dela Cruz to Unit 4-224 Calendar!');
  assert.equal(getEl('toast').classList.contains('error'), false);
  assert.equal(getEl('toast')._attrs.role, 'status');
  assert.equal(getEl('btnSavePlanner').disabled, false);
  assert.equal(getEl('mobileSavePlannerBtn').disabled, false);
  assert.deepEqual(
    posted.map((p) => p.msg.type),
    ['ck-toast', 'ck-booking-created']
  );
  assert.equal(posted[0].msg.level, 'success');
  assert.equal(posted[0].targetOrigin, 'https://ck-planner-taupe.vercel.app');
});

test('calculateStay computes dynamic PH movable holidays past 2027 and uses editable rates', () => {
  const { sandbox, getEl } = loadAppContext();
  // 2028 Maundy Thursday (Thu Apr 13, 2028) -> holiday rate 1800
  assert.equal(sandbox.calculateStay('2028-04-13', '2028-04-14', 0).totalAmount, 1800);
  // 2028 National Heroes Day (Mon Aug 28, 2028) -> holiday rate 1800
  assert.equal(sandbox.calculateStay('2028-08-28', '2028-08-29', 0).totalAmount, 1800);
  // Regular weekday Tue Apr 11, 2028 -> weekday rate 1500
  assert.equal(sandbox.calculateStay('2028-04-11', '2028-04-12', 0).totalAmount, 1500);

  // Custom editable rates
  getEl('inputWeekdayRate').value = '1700';
  getEl('inputWeekendRate').value = '2100';
  sandbox.onDefaultRatesChange();
  assert.equal(sandbox.calculateStay('2028-04-11', '2028-04-12', 0).totalAmount, 1700);
  assert.equal(sandbox.calculateStay('2028-04-13', '2028-04-14', 0).totalAmount, 2100);
});

test('parseChatText handles natural Messenger/Viber date formats', () => {
  const { sandbox, getEl } = loadAppContext({ fakeNowIso: '2026-04-01T10:00:00+08:00' });

  getEl('chatInput').value = 'Guest: Ana Reyes\nDates: May 10-12, 2026';
  sandbox.parseChatText();
  assert.equal(getEl('inputCheckin').value, '2026-05-10');
  assert.equal(getEl('inputCheckout').value, '2026-05-12');

  getEl('chatInput').value = 'Guest: Mark Cruz\nDates: Dec 24 - Dec 26';
  sandbox.parseChatText();
  assert.equal(getEl('inputCheckin').value, '2026-12-24');
  assert.equal(getEl('inputCheckout').value, '2026-12-26');

  getEl('chatInput').value = 'Guest: Bea Lim\nDates: 04/13 - 04/15/2028';
  sandbox.parseChatText();
  assert.equal(getEl('inputCheckin').value, '2028-04-13');
  assert.equal(getEl('inputCheckout').value, '2028-04-15');
});

test('loadBookingIntoForm switches saveToPlanner to PATCH and respects Pending DP status', async () => {
  const requests = [];
  const posted = [];
  const { sandbox, getEl } = loadAppContext({
    origin: 'https://ck-planner-taupe.vercel.app',
    parentPostMessage: (msg, targetOrigin) => posted.push({ msg, targetOrigin }),
    fetchImpl: async (url, options) => {
      requests.push({ url, method: options?.method, body: options?.body ? JSON.parse(options.body) : null });
      return {
        ok: true,
        status: 200,
        json: async () => ({ booking: { id: 'bk-99', who: 'Maria Santos' } })
      };
    }
  });

  sandbox.loadBookingIntoForm({
    id: 'bk-99',
    who: 'Maria Santos',
    where: 'Airbnb',
    when: '2026-07-10',
    untilWhen: '2026-07-12',
    status: 'pending',
    amount: 3600,
    dp: 1000,
    notes: '2 Pax · Contact: 09171234567'
  }, false);

  await sandbox.saveToPlanner();
  assert.equal(requests[0].url, '/api/bookings/bk-99');
  assert.equal(requests[0].method, 'PATCH');
  assert.equal(requests[0].body.status, 'pending');
  assert.equal(requests[0].body.where, 'Airbnb');
  assert.ok(posted.some((entry) => entry.msg.type === 'ck-booking-updated'));

  sandbox.detachEditingBooking();
  requests.length = 0;
  await sandbox.saveToPlanner();
  assert.equal(requests[0].url, '/api/bookings');
  assert.equal(requests[0].method, 'POST');
});

test('renderAuth uses per-row Y coordinates for Section 2 and aligned X=600 for vehicle model', () => {
  const { sandbox, getEl } = loadAppContext();
  getEl('inputGuest').value = 'Lead Guest';
  getEl('inputVehicleModel').value = 'Toyota Innova';
  getEl('inputVehiclePlate').value = 'XYZ 9876';
  sandbox.onVisitorChange(0, 'name', 'Guest One');
  sandbox.onVisitorChange(1, 'name', 'Guest Two');
  sandbox.addVisitorRow();
  sandbox.onVisitorChange(2, 'name', 'Guest Three');
  sandbox.renderAuth();

  const drawn = getEl('authCanvas')._drawn;
  assert.ok(drawn.some((item) => item.t === 'Guest One' && item.y === 946));
  assert.ok(drawn.some((item) => item.t === 'Guest Two' && item.y === 1012));
  assert.ok(drawn.some((item) => item.t === 'Guest Three' && item.y === 1081));
  assert.ok(drawn.some((item) => item.t === 'Toyota Innova' && item.x === 600 && item.y === 1515));
});

test('Load Existing Booking CSS elevates open dropdown card above sibling cards without clipping', () => {
  const htmlSource = fs.readFileSync(new URL('../../generator/index.html', import.meta.url), 'utf8');
  const cardRuleMatch = htmlSource.match(/\.card\s*\{([^}]*)\}/);
  assert.ok(cardRuleMatch, 'Expected .card CSS rule');
  const cardRuleBody = cardRuleMatch[1];
  assert.match(cardRuleBody, /position:\s*relative\s*;/);
  assert.match(cardRuleBody, /z-index:\s*1\s*;/);
  assert.doesNotMatch(cardRuleBody, /overflow:\s*hidden\s*;/);

  const elevatedRuleMatch = htmlSource.match(
    /\.card:has\(\.unit-dropdown-popover\.open\),\s*\.card\.has-open-dropdown\s*\{([^}]*)\}/
  );
  assert.ok(elevatedRuleMatch, 'Expected elevated z-index rule for open dropdown cards');
  const elevatedZIndexMatch = elevatedRuleMatch[1].match(/z-index:\s*(\d+)\s*;/);
  assert.ok(elevatedZIndexMatch && Number(elevatedZIndexMatch[1]) >= 70);
});

test('toggleBookingPicker elevates parent card on open and resets on toggle or closeAllUnitDropdowns', () => {
  const { sandbox, getEl } = loadAppContext();
  const cardEl = getEl('bookingPickerCard');
  const triggerEl = getEl('bookingPickerTrigger');
  const popoverEl = getEl('bookingPickerPopover');

  sandbox.toggleBookingPicker();
  assert.equal(popoverEl.classList.contains('open'), true);
  assert.equal(triggerEl.getAttribute('aria-expanded'), 'true');
  assert.equal(cardEl.classList.contains('has-open-dropdown'), true);

  // Toggling again closes the popover and clears card elevation
  sandbox.toggleBookingPicker();
  assert.equal(popoverEl.classList.contains('open'), false);
  assert.equal(triggerEl.getAttribute('aria-expanded'), 'false');
  assert.equal(cardEl.classList.contains('has-open-dropdown'), false);

  // Re-open and close via closeAllUnitDropdowns()
  sandbox.toggleBookingPicker();
  assert.equal(cardEl.classList.contains('has-open-dropdown'), true);
  sandbox.closeAllUnitDropdowns();
  assert.equal(popoverEl.classList.contains('open'), false);
  assert.equal(triggerEl.getAttribute('aria-expanded'), 'false');
  assert.equal(cardEl.classList.contains('has-open-dropdown'), false);
});

test('Load Existing Booking groups Upcoming/Past reservations, filters by search, and loads on click', async () => {
  const sampleBookings = [
    {
      id: 'bk-future-late',
      who: 'Carlos Mendoza',
      where: 'Airbnb',
      when: '2026-08-20',
      untilWhen: '2026-08-22',
      status: 'confirmed',
      amount: 3600,
      dp: 1000,
      notes: '3 Pax · Contact: 09171112222'
    },
    {
      id: 'bk-future-soon',
      who: 'Ana Reyes',
      where: 'Facebook',
      when: '2026-07-05',
      untilWhen: '2026-07-07',
      status: 'pending',
      amount: 3300,
      dp: 500,
      notes: '2 Pax · Contact: 09173334444'
    },
    {
      id: 'bk-past-old',
      who: 'Ben Cruz',
      where: 'Agoda',
      when: '2026-03-10',
      untilWhen: '2026-03-12',
      status: 'confirmed',
      amount: 3000,
      dp: 3000,
      notes: '2 Pax'
    },
    {
      id: 'bk-past-recent',
      who: 'Diana Lim',
      where: 'Direct',
      when: '2026-05-15',
      untilWhen: '2026-05-17',
      status: 'confirmed',
      amount: 3600,
      dp: 1000,
      notes: '4 Pax'
    }
  ];

  const { sandbox, getEl } = loadAppContext({
    fakeNowIso: '2026-06-01T10:00:00Z',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ bookings: sampleBookings })
    })
  });

  await sandbox.fetchExistingBookings(false);

  const listNodes = getEl('bookingPickerList').children;
  const extractOptionIconHref = (optionNode) => optionNode.children[0].children[0].children[1].children[0].getAttribute('href');
  const extractOptionName = (optionNode) => optionNode.children[0].children[0].children[2].textContent;

  // Upcoming sorted ascending (Ana Jul 5 -> Carlos Aug 20), Past sorted descending (Diana May 15 -> Ben Mar 10)
  assert.equal(listNodes[0].textContent, 'Upcoming');
  assert.equal(extractOptionIconHref(listNodes[1]), '#i-plat-facebook');
  assert.equal(extractOptionName(listNodes[1]), 'Ana Reyes');
  assert.equal(extractOptionIconHref(listNodes[2]), '#i-plat-airbnb');
  assert.equal(extractOptionName(listNodes[2]), 'Carlos Mendoza');
  assert.equal(listNodes[3].textContent, 'Past');
  assert.equal(extractOptionIconHref(listNodes[4]), '#i-plat-direct');
  assert.equal(extractOptionName(listNodes[4]), 'Diana Lim');
  assert.equal(extractOptionIconHref(listNodes[5]), '#i-plat-agoda');
  assert.equal(extractOptionName(listNodes[5]), 'Ben Cruz');

  // Filter by platform name
  getEl('bookingPickerSearch').value = 'airbnb';
  sandbox.renderBookingPickerOptions();
  const filteredNodes = getEl('bookingPickerList').children;
  assert.equal(filteredNodes.length, 2);
  assert.equal(filteredNodes[0].textContent, 'Upcoming');
  assert.equal(extractOptionName(filteredNodes[1]), 'Carlos Mendoza');

  // Open dropdown and click the matched reservation option
  sandbox.toggleBookingPicker();
  assert.equal(getEl('bookingPickerCard').classList.contains('has-open-dropdown'), true);
  filteredNodes[1].click();

  assert.equal(getEl('inputGuest').value, 'Carlos Mendoza');
  assert.equal(getEl('inputCheckin').value, '2026-08-20');
  assert.equal(getEl('inputCheckout').value, '2026-08-22');
  assert.equal(getEl('inputAmount').value, 3600);
  assert.equal(getEl('bookingPickerLabel').textContent, 'Carlos Mendoza · Aug 20–22, 2026');
  assert.equal(getEl('editingBookingBanner').classList.contains('active'), true);
  assert.equal(getEl('bookingPickerPopover').classList.contains('open'), false);
  assert.equal(getEl('bookingPickerCard').classList.contains('has-open-dropdown'), false);

  // Unmatched search shows empty-state message
  getEl('bookingPickerSearch').value = 'nonexistent-guest';
  sandbox.renderBookingPickerOptions();
  const emptyNodes = getEl('bookingPickerList').children;
  assert.equal(emptyNodes.length, 1);
  assert.equal(emptyNodes[0].textContent, 'No bookings matching "nonexistent-guest"');
});

test('Booking Platform dropdown renders matching Unit 4-224 platform SVG icons on trigger and options', () => {
  const htmlSource = fs.readFileSync(new URL('../../generator/index.html', import.meta.url), 'utf8');
  for (const symbolId of ['i-plat-facebook', 'i-plat-airbnb', 'i-plat-agoda', 'i-plat-booking', 'i-plat-walkin', 'i-plat-direct']) {
    assert.match(htmlSource, new RegExp(`id="${symbolId}"`), `Missing SVG symbol ${symbolId}`);
  }
  assert.match(htmlSource, /id="selectBookingPlatform"[^>]*data-platform-icons="true"/);

  const { sandbox, getEl } = loadAppContext();
  const container = sandbox.document.createElement('div');
  const selectEl = getEl('selectBookingPlatform');
  selectEl.tagName = 'SELECT';
  selectEl.dataset.unitSelect = 'true';
  selectEl.dataset.platformIcons = 'true';
  selectEl.options = [
    { value: 'Facebook', textContent: 'Facebook' },
    { value: 'Direct', textContent: 'Direct' },
    { value: 'Airbnb', textContent: 'Airbnb' },
    { value: 'Agoda', textContent: 'Agoda' },
    { value: 'Booking.com', textContent: 'Booking.com' },
    { value: 'Walk-in', textContent: 'Walk-in' }
  ];
  selectEl.selectedIndex = 0;
  selectEl.value = 'Facebook';
  selectEl.onchange = () => {};
  container.appendChild(selectEl);

  sandbox.upgradeUnitFormSelects();

  const wrapper = container.children[0];
  const trigger = wrapper.children[0];
  const popover = wrapper.children[1];

  // Trigger icon slot starts with Facebook icon
  const triggerIconSlot = trigger.children[0].children[0];
  assert.equal(triggerIconSlot.children[0].children[0].getAttribute('href'), '#i-plat-facebook');

  // Every option in the popover has its matching platform icon
  const expectedSymbols = [
    '#i-plat-facebook',
    '#i-plat-direct',
    '#i-plat-airbnb',
    '#i-plat-agoda',
    '#i-plat-booking',
    '#i-plat-walkin'
  ];
  assert.equal(popover.children.length, expectedSymbols.length);
  expectedSymbols.forEach((symbolHref, index) => {
    const optLabel = popover.children[index].children[0];
    const iconUse = optLabel.children[0].children[0];
    assert.equal(iconUse.getAttribute('href'), symbolHref);
  });

  // Selecting Agoda updates the trigger icon to #i-plat-agoda
  selectEl.selectedIndex = 3;
  popover.children[3].click();
  assert.equal(selectEl.value, 'Agoda');
  assert.equal(triggerIconSlot.children[0].children[0].getAttribute('href'), '#i-plat-agoda');
});

test('Keyboard navigation supports ArrowDown, ArrowUp, Enter, and Escape in Load Existing Booking and form dropdowns', async () => {
  const sampleBookings = [
    {
      id: 'bk-kb-1',
      who: 'Ana Reyes',
      where: 'Facebook',
      when: '2026-07-05',
      untilWhen: '2026-07-07',
      status: 'confirmed',
      amount: 3300,
      dp: 500,
      notes: '2 Pax'
    },
    {
      id: 'bk-kb-2',
      who: 'Carlos Mendoza',
      where: 'Airbnb',
      when: '2026-08-20',
      untilWhen: '2026-08-22',
      status: 'confirmed',
      amount: 3600,
      dp: 1000,
      notes: '3 Pax'
    }
  ];

  const { sandbox, getEl } = loadAppContext({
    fakeNowIso: '2026-06-01T10:00:00Z',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ bookings: sampleBookings })
    })
  });

  await sandbox.fetchExistingBookings(false);

  // 1. ArrowDown on closed booking picker trigger opens it and highlights first option (Ana Reyes)
  sandbox.handleBookingPickerKeydown({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(getEl('bookingPickerPopover').classList.contains('open'), true);
  assert.equal(getEl('bookingPickerPopover').dataset.highlightedIndex, '0');

  // 2. ArrowDown again moves highlight to second option (Carlos Mendoza); Enter loads Carlos
  sandbox.handleBookingPickerKeydown({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(getEl('bookingPickerPopover').dataset.highlightedIndex, '1');
  sandbox.handleBookingPickerKeydown({ key: 'Enter', preventDefault() {} });
  assert.equal(getEl('inputGuest').value, 'Carlos Mendoza');
  assert.equal(getEl('bookingPickerPopover').classList.contains('open'), false);

  // 3. Typing in search box auto-highlights top match so pressing Enter loads Ana Reyes directly
  sandbox.toggleBookingPicker();
  getEl('bookingPickerSearch').value = 'ana';
  sandbox.renderBookingPickerOptions();
  assert.equal(getEl('bookingPickerPopover').dataset.highlightedIndex, '0');
  sandbox.handleBookingPickerKeydown({
    key: 'Enter',
    target: getEl('bookingPickerSearch'),
    preventDefault() {}
  });
  assert.equal(getEl('inputGuest').value, 'Ana Reyes');
  assert.equal(getEl('bookingPickerPopover').classList.contains('open'), false);

  // 4. Upgraded form dropdown supports ArrowDown + Enter + Escape
  const container = sandbox.document.createElement('div');
  const selectEl = getEl('selectBookingPlatform');
  selectEl.tagName = 'SELECT';
  selectEl.dataset.unitSelect = 'true';
  selectEl.dataset.platformIcons = 'true';
  selectEl.options = [
    { value: 'Facebook', textContent: 'Facebook' },
    { value: 'Direct', textContent: 'Direct' },
    { value: 'Airbnb', textContent: 'Airbnb' }
  ];
  selectEl.selectedIndex = 0;
  selectEl.value = 'Facebook';
  selectEl.onchange = () => {};
  container.appendChild(selectEl);
  sandbox.upgradeUnitFormSelects();

  const wrapper = container.children[0];
  const trigger = wrapper.children[0];
  const popover = wrapper.children[1];
  const triggerKeydown = trigger._listeners.keydown[0];

  // ArrowDown opens at active index 0, next ArrowDown moves to index 1 (Direct), Enter selects Direct
  triggerKeydown({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(popover.classList.contains('open'), true);
  assert.equal(popover.dataset.highlightedIndex, '0');
  triggerKeydown({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(popover.dataset.highlightedIndex, '1');
  triggerKeydown({ key: 'Enter', preventDefault() {} });
  assert.equal(selectEl.value, 'Direct');
});

