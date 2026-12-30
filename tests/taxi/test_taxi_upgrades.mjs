import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

async function importBundledWebModule(relEntryPath) {
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(
    os.tmpdir(),
    `ck-taxi-test-${path.basename(relEntryPath, '.ts')}-${Date.now()}.mjs`
  );
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, relEntryPath),
      '--bundle',
      '--format=esm',
      '--platform=node',
      `--outfile=${tmpFile}`,
    ],
    { cwd: REPO_ROOT, stdio: 'pipe' }
  );
  try {
    return await import(pathToFileURL(tmpFile).href);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

test('buildTaxiMonthlyCsv includes Odometer (km) column and Latest Odometer Reading in summary', async () => {
  const { buildTaxiMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );

  const csv = buildTaxiMonthlyCsv({
    displayMonth: new Date(2026, 11, 1), // December 2026
    days: [
      {
        date: '2026-12-02', // Wednesday
        driverId: null,
        driverName: null,
        boundary: 0,
        cashbond: 0,
        note: '',
        odometerReading: 123400,
        wednesdayNotes: [
          {
            id: 'wn-1',
            driverId: 'drv-1',
            driverName: 'Juan',
            text: 'Oil checked',
            createdAt: '2026-12-02T08:00:00Z',
          },
        ],
        updatedAt: '2026-12-02T08:00:00Z',
      },
      {
        date: '2026-12-09', // Wednesday
        driverId: null,
        driverName: null,
        boundary: 0,
        cashbond: 0,
        note: '',
        odometerReading: 124540,
        wednesdayNotes: [],
        updatedAt: '2026-12-09T08:00:00Z',
      },
      {
        date: '2026-12-10', // Thursday
        driverId: 'drv-1',
        driverName: 'Juan',
        boundary: 1800,
        expectedBoundary: 1800,
        shortSettled: false,
        cashbond: 100,
        note: 'Full day',
        updatedAt: '2026-12-10T18:00:00Z',
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        date: '2026-12-09',
        category: 'Oil & Fluids',
        amount: 2200,
        description: 'Synthetic oil change',
        createdAt: '2026-12-09T10:00:00Z',
      },
    ],
  });

  const rows = csv.split('\r\n');
  const headerRow = rows.find((r) => r.startsWith('Date,Day,Status,'));
  assert.ok(headerRow, 'Expected CSV header row');
  assert.match(headerRow, /Day Expenses \(PHP\),Odometer \(km\),Notes$/);

  const wed1 = rows.find((r) => r.startsWith('2026-12-02,Wed,'));
  assert.ok(wed1, 'Expected Dec 2 Wednesday row');
  assert.match(wed1, /,0,123400,Juan: Oil checked$/);

  const wed2 = rows.find((r) => r.startsWith('2026-12-09,Wed,'));
  assert.ok(wed2, 'Expected Dec 9 Wednesday row');
  assert.match(wed2, /,2200,124540,$/);

  const thu = rows.find((r) => r.startsWith('2026-12-10,Thu,'));
  assert.ok(thu, 'Expected Dec 10 Thursday row');
  assert.match(thu, /,1800,1800,0,,100,0,,Full day$/);

  assert.ok(
    rows.includes('Latest Odometer Reading (km),124540'),
    'Expected Latest Odometer Reading in Monthly Summary'
  );
});

test('buildPublicTaxiState preserves Wednesday odometerReading while stripping admin-only fields', async () => {
  const taxiUtilsPath = path.join(REPO_ROOT, 'apps/server/dist/taxiUtils.js');
  const { buildPublicTaxiState } = await import(pathToFileURL(taxiUtilsPath).href);

  const result = buildPublicTaxiState(
    [
      {
        id: 'drv-1',
        name: 'Juan',
        initialCashbond: 500,
        cashbondCap: 5000,
        color: 'amber',
        deductions: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    [
      {
        date: '2026-12-09', // Wednesday
        driverId: null,
        driverName: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: 'Private admin note',
        odometerReading: 124540,
        wednesdayNotes: [
          {
            id: 'wn-1',
            driverId: 'drv-1',
            driverName: 'Juan',
            text: 'Check brakes',
            createdAt: '2026-12-09T09:00:00Z',
          },
        ],
        updatedAt: '2026-12-09T09:00:00Z',
      },
      {
        date: '2026-12-10', // Thursday
        driverId: 'drv-1',
        driverName: 'Juan',
        boundary: 1800,
        expectedBoundary: 1800,
        shortSettled: false,
        cashbond: 100,
        note: 'Secret admin note',
        odometerReading: 999999,
        updatedAt: '2026-12-10T18:00:00Z',
      },
    ]
  );

  const wed = result.days.find((d) => d.date === '2026-12-09');
  assert.ok(wed, 'Expected Wednesday entry in public state');
  assert.equal(wed.odometerReading, 124540);
  assert.equal(wed.note, 'Private admin note');
  assert.equal(wed.wednesdayNotes.length, 1);

  const thu = result.days.find((d) => d.date === '2026-12-10');
  assert.ok(thu, 'Expected Thursday entry in public state');
  assert.equal(thu.boundary, 0);
  assert.equal(thu.expectedBoundary, 0);
  assert.equal(thu.note, '');
  assert.equal(thu.cashbond, 100);
  assert.equal(thu.odometerReading, undefined);
});

test('Zero native <select> elements remain in #taxi components or BookingsTable', () => {
  const checkedFiles = [
    'apps/web/src/components/BookingsTable.tsx',
    'apps/web/src/components/TaxiDayModal.tsx',
    'apps/web/src/components/TaxiDriverDropdown.tsx',
    'apps/web/src/components/TaxiExpensesPanel.tsx',
    'apps/web/src/components/TaxiCashbondPanel.tsx',
    'apps/web/src/components/TaxiPlanner.tsx',
    'apps/web/src/components/TaxiQuickFillModal.tsx',
    'apps/web/src/components/TaxiStaffMaintenancePanel.tsx',
    'apps/web/src/components/TaxiStaffAccountsModal.tsx',
    'apps/web/src/components/TaxiPettyCashPanel.tsx',
  ];

  for (const relPath of checkedFiles) {
    const content = readRepoFile(relPath);
    assert.doesNotMatch(
      content,
      /<select[\s>]/i,
      `Found unexpected native <select> element in ${relPath}`
    );
  }
});

test('UI components wire up all new #taxi buttons, keyboard nav, PMS, renewals, MoM deltas, and modal shortcuts', () => {
  const plannerSrc = readRepoFile('apps/web/src/components/TaxiPlanner.tsx');
  assert.match(plannerSrc, /Log Today/, 'Missing Log Today button');
  assert.match(plannerSrc, /unloggedPastDates/, 'Missing unlogged past days computation');
  assert.match(plannerSrc, /unlogged<\/span>/, 'Missing unlogged past days pill');
  assert.match(plannerSrc, /odometerDeltaByDate/, 'Missing weekly odometer delta map');
  assert.match(plannerSrc, /onNavigateDate=/, 'Missing modal date navigation callback');

  const modalSrc = readRepoFile('apps/web/src/components/TaxiDayModal.tsx');
  assert.match(modalSrc, /renderInlineExpensesSection/, 'Missing inline expense logger');
  assert.match(modalSrc, /Add expense for/, 'Missing Add expense for [date] button');
  assert.match(modalSrc, /Same as prev/, 'Missing Same as prev driver shortcut');
  assert.match(modalSrc, /Odometer Reading \(km\)/, 'Missing Wednesday odometer field');
  assert.match(modalSrc, /Previous day/, 'Missing Previous day button in modal header');
  assert.match(modalSrc, /Next day/, 'Missing Next day button in modal header');
  assert.match(modalSrc, /metaKey \|\| keyEvent\.ctrlKey/, 'Missing Cmd/Ctrl+Enter save shortcut');
  assert.match(modalSrc, /role="listbox"/, 'Missing ARIA listbox on DriverSelectDropdown');

  const expensesSrc = readRepoFile('apps/web/src/components/TaxiExpensesPanel.tsx');
  assert.match(expensesSrc, /Service &amp; Renewals/, 'Missing Service & Renewals button');
  assert.match(expensesSrc, /PMS overdue by/, 'Missing PMS overdue status');
  assert.match(expensesSrc, /PMS due in/, 'Missing PMS due soon status');
  assert.match(expensesSrc, /LTO Registration Expiry/, 'Missing LTO expiry field');
  assert.match(expensesSrc, /LTFRB Franchise Expiry/, 'Missing Franchise expiry field');
  assert.match(expensesSrc, /Insurance Expiry/, 'Missing Insurance expiry field');
  assert.match(expensesSrc, /Search oil, brake, tire\.\.\./, 'Missing expense search input');
  assert.match(expensesSrc, /Search all time/, 'Missing Search all time fallback button');
  assert.match(expensesSrc, /Highest ₱/, 'Missing sort toggle');
  assert.match(expensesSrc, /window\.addEventListener\('keydown', handleEscape, true\)/, 'CategoryDropdown should capture Escape');

  const cashbondSrc = readRepoFile('apps/web/src/components/TaxiCashbondPanel.tsx');
  assert.match(cashbondSrc, /prevMonthNetProfit/, 'Missing MoM net profit comparison');
  assert.match(cashbondSrc, /expensesDelta/, 'Missing MoM expenses comparison');
  assert.match(cashbondSrc, /vs \{prevMonthLabel\}/, 'Missing MoM delta label on KPI cards');
  assert.match(cashbondSrc, /monthDaysDriven/, 'Missing per-driver monthly stats on cashbond cards');

  const driverDropdownSrc = readRepoFile('apps/web/src/components/TaxiDriverDropdown.tsx');
  assert.match(driverDropdownSrc, /ArrowDown/, 'Missing ArrowDown keyboard nav in TaxiDriverDropdown');
  assert.match(driverDropdownSrc, /ArrowUp/, 'Missing ArrowUp keyboard nav in TaxiDriverDropdown');
});

test('Server routes validate and persist PMS interval, last PMS odometer, and renewal expiry dates', () => {
  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /\/taxi\/wednesday\/:date\/odometer/, 'Missing odometer PATCH route');
  assert.match(routesSrc, /\/taxi\/expenses\/:id/, 'Missing expense PATCH route');
  assert.match(routesSrc, /pmsIntervalKm/, 'Missing pmsIntervalKm handling in settings route');
  assert.match(routesSrc, /lastPmsOdometer/, 'Missing lastPmsOdometer handling in settings route');
  assert.match(routesSrc, /ltoExpiry/, 'Missing ltoExpiry handling in settings route');
  assert.match(routesSrc, /franchiseExpiry/, 'Missing franchiseExpiry handling in settings route');
  assert.match(routesSrc, /insuranceExpiry/, 'Missing insuranceExpiry handling in settings route');
});

test('buildUnitMonthlyCsv exports overlapping bookings, balances, and monthly summary', async () => {
  const { buildUnitMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportUnitCsv.ts'
  );

  const csv = buildUnitMonthlyCsv({
    displayMonth: new Date(2026, 11, 1), // December 2026
    bookings: [
      {
        id: 'b-1',
        who: 'Maria Santos',
        where: 'Airbnb',
        when: '2026-12-05',
        untilWhen: '2026-12-08',
        amount: 4800,
        dp: 2000,
        status: 'confirmed',
        notes: 'Early check-in, extra pillow',
      },
      {
        id: 'b-2',
        who: 'Jose Rizal',
        where: 'Facebook',
        when: '2026-12-20',
        untilWhen: '2026-12-22',
        amount: 3600,
        dp: 3600,
        status: 'pending',
        notes: '',
      },
      {
        id: 'b-3',
        who: 'Cancelled Guest',
        where: 'Agoda',
        when: '2026-12-10',
        untilWhen: '2026-12-12',
        amount: 3000,
        dp: 0,
        status: 'cancelled',
        notes: 'Changed plans',
      },
      {
        id: 'b-4',
        who: 'November Guest',
        where: 'Direct',
        when: '2026-11-10',
        untilWhen: '2026-11-12',
        amount: 3000,
        dp: 1500,
        status: 'confirmed',
        notes: '',
      },
    ],
  });

  const rows = csv.split('\r\n');
  assert.ok(rows.includes('CK Transient Inn — Unit 4-224 Monthly Report — December 2026'));
  assert.ok(
    rows.includes(
      'Guest,Platform,Status,Check-in,Check-out,Nights,Total Rate (PHP),Downpayment (PHP),Balance (PHP),Notes'
    )
  );
  assert.ok(
    rows.includes(
      'Maria Santos,Airbnb,confirmed,2026-12-05,2026-12-08,3,4800,2000,2800,"Early check-in, extra pillow"'
    )
  );
  assert.ok(rows.includes('Jose Rizal,Facebook,pending,2026-12-20,2026-12-22,2,3600,3600,0,'));
  assert.ok(!rows.some((r) => r.includes('November Guest')), 'Should exclude bookings outside month');
  assert.ok(rows.includes('Total Bookings,3'));
  assert.ok(rows.includes('Confirmed,1'));
  assert.ok(rows.includes('Pending,1'));
  assert.ok(rows.includes('Cancelled,1'));
  assert.ok(rows.includes('Active Nights,5'));
  assert.ok(rows.includes('Gross Revenue (PHP),8400'));
  assert.ok(rows.includes('Total Downpayments (PHP),5600'));
  assert.ok(rows.includes('Remaining Balance (PHP),2800'));
});

test('buildDriverMonthlyCsv exports per-driver daily rows, monthly summary, and all-time ledger', async () => {
  const { buildDriverMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );

  const csv = buildDriverMonthlyCsv({
    displayMonth: new Date(2026, 11, 1), // December 2026
    driver: {
      id: 'drv-1',
      name: 'Juan Dela Cruz',
      initialCashbond: 1000,
      cashbondCap: 5000,
      color: 'amber',
      deductions: [
        {
          id: 'ded-1',
          date: '2026-12-08',
          amount: 300,
          reason: 'Side mirror clip',
          type: 'deduction',
        },
      ],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
    days: [
      {
        date: '2026-12-03',
        driverId: 'drv-1',
        driverName: 'Juan Dela Cruz',
        boundary: 1700,
        expectedBoundary: 1700,
        shortSettled: false,
        cashbond: 100,
        note: 'Clean shift',
        updatedAt: '2026-12-03T18:00:00Z',
      },
      {
        date: '2026-12-04',
        driverId: 'drv-1',
        driverName: 'Juan Dela Cruz',
        boundary: 1500,
        expectedBoundary: 1700,
        shortSettled: false,
        cashbond: 100,
        note: 'Rainy afternoon',
        updatedAt: '2026-12-04T18:00:00Z',
      },
      {
        date: '2026-11-28',
        driverId: 'drv-1',
        driverName: 'Juan Dela Cruz',
        boundary: 1700,
        expectedBoundary: 1700,
        shortSettled: false,
        cashbond: 100,
        note: 'Prev month',
        updatedAt: '2026-11-28T18:00:00Z',
      },
      {
        date: '2026-12-05',
        driverId: 'drv-2',
        driverName: 'Other Driver',
        boundary: 1700,
        expectedBoundary: 1700,
        shortSettled: false,
        cashbond: 100,
        note: '',
        updatedAt: '2026-12-05T18:00:00Z',
      },
    ],
  });

  const rows = csv.split('\r\n');
  assert.ok(rows.includes('CK-Planner Taxi Driver Statement — Juan Dela Cruz (December 2026)'));
  assert.ok(rows.includes('2026-12-03,Thu,1700,1700,0,,100,Clean shift'));
  assert.ok(rows.includes('2026-12-04,Fri,1500,1700,200,No,100,Rainy afternoon'));
  assert.ok(!rows.some((r) => r.includes('Other Driver')));
  assert.ok(rows.includes('Days Driven,2'));
  assert.ok(rows.includes('Total Boundary (PHP),3200'));
  assert.ok(rows.includes('Total Cashbond Earned (PHP),200'));
  assert.ok(rows.includes('Unsettled Month Short (PHP),200'));
  assert.ok(rows.includes('Total Days Driven,3'));
  assert.ok(rows.includes('Current Cashbond Balance (PHP),1000'));
  assert.ok(rows.includes('2026-12-08,Deduction,Side mirror clip,300'));
});

test('Unit 4-224 and #taxi components wire up unpaid balance, turnover pills, CSV exports, and Oil Change PMS sync', () => {
  const statCardsSrc = readRepoFile('apps/web/src/components/StatCards.tsx');
  assert.match(statCardsSrc, /upcomingUnpaidBalance/, 'Missing upcoming unpaid balance in StatCards');
  assert.match(statCardsSrc, /unpaid balance/, 'Missing unpaid balance label in StatCards');
  assert.match(statCardsSrc, /Checking in today:/, 'Missing Checking in today pill in StatCards');
  assert.match(statCardsSrc, /Checking out today:/, 'Missing Checking out today pill in StatCards');

  const bookingsTableSrc = readRepoFile('apps/web/src/components/BookingsTable.tsx');
  assert.match(bookingsTableSrc, /In Today/, 'Missing In Today badge in BookingsTable');
  assert.match(bookingsTableSrc, /Out Today/, 'Missing Out Today badge in BookingsTable');
  assert.match(bookingsTableSrc, /Bal ₱/, 'Missing unpaid balance badge in BookingsTable');

  const appSrc = readRepoFile('apps/web/src/App.tsx');
  assert.match(appSrc, /downloadUnitMonthlyCsv/, 'Missing Unit CSV export wiring in App.tsx');
  assert.match(appSrc, /Export CSV/, 'Missing Export CSV button in App.tsx');
  assert.match(appSrc, /onSelectBooking=\{openModalToEdit\}/, 'Missing turnover click handler on StatCards');

  const expensesSrc = readRepoFile('apps/web/src/components/TaxiExpensesPanel.tsx');
  assert.match(expensesSrc, /syncPmsOnOilChange/, 'Missing Oil Change PMS sync state in TaxiExpensesPanel');
  assert.match(expensesSrc, /Also update Last Oil Change \/ PMS to/, 'Missing Oil Change PMS sync checkbox in TaxiExpensesPanel');

  const dayModalSrc = readRepoFile('apps/web/src/components/TaxiDayModal.tsx');
  assert.match(dayModalSrc, /effectivePmsTargetKm/, 'Missing effectivePmsTargetKm in TaxiDayModal');
  assert.match(dayModalSrc, /Also update Last Oil Change \/ PMS to/, 'Missing Oil Change PMS sync checkbox in TaxiDayModal');

  const cashbondSrc = readRepoFile('apps/web/src/components/TaxiCashbondPanel.tsx');
  assert.match(cashbondSrc, /downloadDriverMonthlyCsv/, 'Missing per-driver CSV export in TaxiCashbondPanel');
  assert.match(cashbondSrc, /monthCashbond/, 'Missing current month cashbond in TaxiCashbondPanel statement');
});

test('formatGuestCheckInSummary formats Messenger/Viber check-in confirmation cleanly', async () => {
  const { formatGuestCheckInSummary } = await importBundledWebModule(
    'apps/web/src/utils/bookingSummary.ts'
  );

  const partial = formatGuestCheckInSummary({
    who: 'Maria Santos',
    when: '2026-12-20',
    untilWhen: '2026-12-22',
    amount: 3600,
    dp: 1000,
    notes: 'Extra pillow',
  });
  assert.match(partial, /CK Transient Inn — Unit 4-224/);
  assert.match(partial, /Guest: Maria Santos/);
  assert.match(partial, /Check-in: Dec 20, 2026 \(2:00 PM\)/);
  assert.match(partial, /Check-out: Dec 22, 2026 \(11:00 AM\)/);
  assert.match(partial, /Stay: 2 nights/);
  assert.match(partial, /Total Rate: ₱3,600/);
  assert.match(partial, /Downpayment Paid: ₱1,000/);
  assert.match(partial, /Remaining Balance: ₱2,600 \(due upon check-in\)/);
  assert.match(partial, /Notes: Extra pillow/);

  const paid = formatGuestCheckInSummary({
    who: 'Jose Rizal',
    when: '2026-12-24',
    untilWhen: '2026-12-25',
    amount: 1800,
    dp: 1800,
  });
  assert.match(paid, /Stay: 1 night/);
  assert.match(paid, /Payment Status: Fully Paid/);
});

test('Functional React render tests: StatCards MoM deltas, BookingsTable Mark Paid/Unpaid/Sort/Copy, BookingModal Copy, and TaxiQuickFillModal', () => {
  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');

  globalThis.__viteGlob = () => ({});
  function loadComponent(relPath) {
    const tmpFile = path.join(
      REPO_ROOT,
      'apps/web',
      `.tmp-test-${path.basename(relPath, '.tsx')}-${Date.now()}.cjs`
    );
    execFileSync(
      esbuildBin,
      [
        path.join(REPO_ROOT, relPath),
        '--bundle',
        '--format=cjs',
        '--platform=node',
        '--jsx=automatic',
        '--external:react',
        '--external:react/jsx-runtime',
        '--external:react-dom',
        '--define:import.meta.glob=globalThis.__viteGlob',
        `--outfile=${tmpFile}`,
      ],
      { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
    );
    try {
      return webRequire(tmpFile);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  const { StatCards } = loadComponent('apps/web/src/components/StatCards.tsx');
  const statHtml = renderToStaticMarkup(
    React.createElement(StatCards, {
      displayMonth: new Date(2026, 11, 1),
      isLoading: false,
      bookings: [
        {
          id: 'nov-1',
          who: 'Nov Guest',
          where: 'Airbnb',
          when: '2026-11-10',
          untilWhen: '2026-11-12',
          amount: 3000,
          dp: 3000,
          status: 'confirmed',
        },
        {
          id: 'dec-1',
          who: 'Dec Guest',
          where: 'Facebook',
          when: '2026-12-10',
          untilWhen: '2026-12-14',
          amount: 7200,
          dp: 2000,
          status: 'confirmed',
        },
      ],
    })
  );
  assert.match(statHtml, /\+₱4,200.*vs Nov/, 'Expected MoM profit delta vs Nov');
  assert.match(statHtml, /\+6% vs Nov/, 'Expected MoM occupancy delta vs Nov (13% vs 7%)');

  const { BookingsTable } = loadComponent('apps/web/src/components/BookingsTable.tsx');
  const tableHtml = renderToStaticMarkup(
    React.createElement(BookingsTable, {
      bookings: [
        {
          id: 'b-unpaid',
          who: 'Maria Santos',
          where: 'Airbnb',
          when: '2026-12-20',
          untilWhen: '2026-12-22',
          amount: 3600,
          dp: 1000,
          status: 'confirmed',
        },
        {
          id: 'b-paid',
          who: 'Paid Guest',
          where: 'Direct',
          when: '2026-12-23',
          untilWhen: '2026-12-24',
          amount: 1800,
          dp: 1800,
          status: 'confirmed',
        },
      ],
      onBookingsChanged: () => {},
    })
  );
  assert.match(tableHtml, /Unpaid \(1\)/, 'Expected Unpaid (1) filter button');
  assert.match(tableHtml, /Soonest/, 'Expected Soonest sort button');
  assert.match(tableHtml, /Mark Paid/, 'Expected Mark Paid action button for unpaid booking');
  assert.match(tableHtml, /Copy check-in summary for Maria Santos/, 'Expected Copy Summary action');

  const { BookingModal } = loadComponent('apps/web/src/components/BookingModal.tsx');
  const modalHtml = renderToStaticMarkup(
    React.createElement(BookingModal, {
      isOpen: true,
      editingBooking: {
        id: 'b-edit',
        who: 'Maria Santos',
        where: 'Airbnb',
        when: '2026-12-20',
        untilWhen: '2026-12-22',
        amount: 3600,
        dp: 1000,
        status: 'confirmed',
      },
      onCloseModal: () => {},
      onBookingCreated: () => {},
    })
  );
  assert.match(modalHtml, /Copy Check-in Info/, 'Expected Copy Check-in Info button in BookingModal');

  const { TaxiQuickFillModal } = loadComponent('apps/web/src/components/TaxiQuickFillModal.tsx');
  const qfHtml = renderToStaticMarkup(
    React.createElement(TaxiQuickFillModal, {
      isOpen: true,
      drivers: [
        {
          id: 'drv-1',
          name: 'Juan',
          initialCashbond: 0,
          cashbondCap: null,
          deductions: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      daysByDate: new Map([
        [
          '2026-12-08',
          {
            date: '2026-12-08',
            driverId: 'drv-1',
            driverName: 'Juan',
            boundary: 1700,
            cashbond: 100,
            note: '',
            updatedAt: '2026-12-08T18:00:00Z',
          },
        ],
      ]),
      driverBalances: new Map([['drv-1', 100]]),
      defaultBoundary: 1700,
      defaultCashbond: 100,
      initialStartDate: '2026-12-07', // Mon
      initialEndDate: '2026-12-11', // Fri (includes Wed Dec 9 + logged Tue Dec 8 => 3 driving days)
      onClose: () => {},
      onSaved: () => {},
    })
  );
  assert.match(qfHtml, /Quick-Fill Driving Days/);
  assert.match(qfHtml, /3 driving days/, 'Expected 5 days - 1 Wed - 1 logged = 3 driving days');
  assert.match(qfHtml, /1 Wed/, 'Expected skipped Wednesday count');
  assert.match(qfHtml, /1 logged/, 'Expected skipped already-logged count');
  assert.match(qfHtml, /Fill 3 Days/);

  const dragModalHtml = renderToStaticMarkup(
    React.createElement(BookingModal, {
      isOpen: true,
      initialCheckIn: '2026-12-17',
      initialCheckOut: '2026-12-20',
      weekdayRate: 1500,
      weekendRate: 1800,
      onCloseModal: () => {},
      onBookingCreated: () => {},
    })
  );
  assert.match(dragModalHtml, /value="2026-12-17"/, 'Expected prefilled drag check-in date');
  assert.match(dragModalHtml, /value="2026-12-20"/, 'Expected prefilled drag check-out date');
  assert.match(dragModalHtml, /3 nights/, 'Expected 3 nights auto-calculated from drag range');
});

test('formatMonthlyOpenDatesReply groups open dates into ranges, skips past days in current month, and handles fully booked', async () => {
  const { formatMonthlyOpenDatesReply } = await importBundledWebModule(
    'apps/web/src/utils/bookingSummary.ts'
  );

  const reply = formatMonthlyOpenDatesReply({
    displayMonth: new Date(2026, 11, 1), // December 2026
    todayIso: '2026-12-16',
    weekdayRate: 1500,
    weekendRate: 1800,
    bookings: [
      { when: '2026-12-15', untilWhen: '2026-12-17', status: 'confirmed' }, // occupies 15, 16; turnover open on 17
      { when: '2026-12-20', untilWhen: '2026-12-22', status: 'confirmed' }, // occupies 20, 21; open on 22
      { when: '2026-12-25', untilWhen: '2027-01-01', status: 'confirmed' }, // occupies 25..31
      { when: '2026-12-18', untilWhen: '2026-12-19', status: 'cancelled' }, // cancelled should stay open
    ],
  });

  assert.match(reply, /CK Transient Inn — Unit 4-224 \(Baguio City\)/);
  assert.match(reply, /Available Dates for December 2026:/);
  assert.match(reply, /• Dec 17–19, Dec 22–24/);
  assert.match(reply, /Weekday: ₱1,500 \/ night/);
  assert.match(reply, /Weekend \/ Peak: ₱1,800 \/ night/);

  const fullyBooked = formatMonthlyOpenDatesReply({
    displayMonth: new Date(2026, 11, 1),
    todayIso: '2026-12-28',
    bookings: [{ when: '2026-12-28', untilWhen: '2027-01-02', status: 'confirmed' }],
  });
  assert.match(fullyBooked, /December 2026 is currently fully booked\./);

  const timelineSrc = readRepoFile('apps/web/src/components/PlannerTimeline.tsx');
  assert.match(timelineSrc, /Copy Open Dates/, 'Expected Copy Open Dates button in PlannerTimeline');
  assert.match(timelineSrc, /Select Range/, 'Expected Select Range tap-mode button in PlannerTimeline');
  assert.match(timelineSrc, /Tap check-in date, then tap check-out date/, 'Expected Tap Range prompt banner');
  assert.match(timelineSrc, /startDateDrag/, 'Expected click-and-drag range selection in PlannerTimeline');
  assert.match(timelineSrc, /Release to open booking modal/, 'Expected live drag banner in PlannerTimeline');
  assert.match(timelineSrc, /inline-flex lg:hidden[\s\S]*Select Range/, 'Expected Select Range hidden on desktop (lg:hidden)');

  const flatReply = formatMonthlyOpenDatesReply({
    displayMonth: new Date(2026, 11, 1),
    todayIso: '2026-12-16',
    weekdayRate: 2000,
    weekendRate: 2000,
    bookings: [],
  });
  assert.match(flatReply, /Flat Rate: ₱2,000 \/ night/, 'Expected Flat Rate label when weekday and weekend rates match');

  const appSrc = readRepoFile('apps/web/src/App.tsx');
  assert.match(appSrc, /UnitRatesPopover/, 'Expected UnitRatesPopover wired in App.tsx');
  assert.match(appSrc, /handleUnitRatesSave/, 'Expected handleUnitRatesSave in App.tsx');
  assert.match(appSrc, /ck-rates-sync/, 'Expected ck-rates-sync postMessage to Generator');

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(REPO_ROOT, 'apps/web', `.tmp-test-UnitRatesPopover-${Date.now()}.cjs`);
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, 'apps/web/src/components/UnitRatesPopover.tsx'),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    const { UnitRatesPopover } = webRequire(tmpFile);
    const mockTheme = { focusRing: 'focus-visible:ring-emerald-500' };
    const splitHtml = renderToStaticMarkup(
      React.createElement(UnitRatesPopover, {
        weekdayRate: 1500,
        weekendRate: 1800,
        activeTheme: mockTheme,
        onSaveRates: () => {},
      })
    );
    assert.match(splitHtml, /Rates/, 'Expected Rates button label');
    assert.match(splitHtml, /₱1,500\/₱1,800/, 'Expected compact weekday/weekend summary');

    const flatHtml = renderToStaticMarkup(
      React.createElement(UnitRatesPopover, {
        weekdayRate: 2200,
        weekendRate: 2200,
        activeTheme: mockTheme,
        onSaveRates: () => {},
      })
    );
    assert.match(flatHtml, /₱2,200 flat/, 'Expected compact flat rate summary');
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('Submit-for-Approval maintenance & expenses: strict staff boundary, pending exclusion, receipt validation, and admin review UI', async () => {
  const taxiUtilsPath = path.join(REPO_ROOT, 'apps/server/dist/taxiUtils.js');
  const {
    buildPublicTaxiState,
    calculateExpenseSummary,
    parseOptionalReceiptImage,
  } = await import(pathToFileURL(taxiUtilsPath).href);

  const sampleExpenses = [
    {
      id: 'exp-approved',
      date: '2026-12-10',
      category: 'Oil & Fluids',
      amount: 2000,
      description: 'Approved oil change',
      status: 'approved',
      createdAt: '2026-12-10T08:00:00Z',
    },
    {
      id: 'exp-pending-staff1',
      date: '2026-12-11',
      category: 'Tires & Brakes',
      amount: 850,
      description: 'Front brake pads',
      status: 'pending',
      submittedBy: 'staff_driver',
      receiptImage: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      createdAt: '2026-12-11T09:00:00Z',
    },
    {
      id: 'exp-pending-staff2',
      date: '2026-12-12',
      category: 'Maintenance',
      amount: 500,
      description: 'Other staff submission',
      status: 'pending',
      submittedBy: 'other_staff',
      createdAt: '2026-12-12T09:00:00Z',
    },
  ];

  const staffView = buildPublicTaxiState([], [], sampleExpenses, 'staff_driver');
  assert.equal(staffView.expenses.length, 1);
  assert.equal(staffView.expenses[0].id, 'exp-pending-staff1');

  const summary = calculateExpenseSummary(sampleExpenses, '2026-12');
  assert.equal(summary.monthExpenses, 2000);
  assert.equal(summary.monthCount, 1);
  assert.equal(summary.totalExpenses, 2000);

  assert.equal(parseOptionalReceiptImage(null), null);
  assert.equal(
    parseOptionalReceiptImage('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );
  assert.equal(parseOptionalReceiptImage('data:text/html;base64,PHNjcmlwdD4='), 'invalid');

  const { buildTaxiMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );
  const csv = buildTaxiMonthlyCsv({
    displayMonth: new Date(2026, 11, 1),
    days: [],
    expenses: sampleExpenses,
  });
  assert.match(csv, /Total Expenses \(PHP\),2000/);
  assert.doesNotMatch(csv, /Front brake pads/);

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /\/taxi\/expenses\/submit/);
  assert.match(routesSrc, /\/taxi\/expenses\/pending\/:id/);
  const appSrc = readRepoFile('apps/server/src/app.ts');
  assert.match(appSrc, /express\.json\(\{ limit: '2mb' \}\)/);

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');

  function loadComp(relPath) {
    const tmpFile = path.join(
      REPO_ROOT,
      'apps/web',
      `.tmp-test-${path.basename(relPath, '.tsx')}-${Date.now()}.cjs`
    );
    execFileSync(
      esbuildBin,
      [
        path.join(REPO_ROOT, relPath),
        '--bundle',
        '--format=cjs',
        '--platform=node',
        '--jsx=automatic',
        '--external:react',
        '--external:react/jsx-runtime',
        '--external:react-dom',
        `--outfile=${tmpFile}`,
      ],
      { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
    );
    try {
      return webRequire(tmpFile);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  const { TaxiCashbondPanel } = loadComp('apps/web/src/components/TaxiCashbondPanel.tsx');
  const cashbondHtml = renderToStaticMarkup(
    React.createElement(TaxiCashbondPanel, {
      readOnly: false,
      drivers: [],
      days: [
        {
          date: '2026-12-10',
          driverId: 'drv-1',
          driverName: 'Juan',
          boundary: 3000,
          expectedBoundary: 3000,
          shortSettled: false,
          cashbond: 100,
          note: '',
          updatedAt: '2026-12-10T18:00:00Z',
        },
      ],
      expenses: sampleExpenses,
      displayMonth: new Date(2026, 11, 1),
      selectedDriverId: 'all',
      isLoading: false,
      onStateChanged: () => {},
    })
  );
  assert.match(cashbondHtml, /In ₱3,000 · Exp ₱2,000/, 'Cashbond KPI should exclude pending expenses');

  const { TaxiStaffMaintenancePanel } = loadComp(
    'apps/web/src/components/TaxiStaffMaintenancePanel.tsx'
  );
  const staffHtml = renderToStaticMarkup(
    React.createElement(TaxiStaffMaintenancePanel, {
      expenses: [sampleExpenses[1]],
      onStateChanged: () => {},
    })
  );
  assert.match(staffHtml, /Report Maintenance \/ Expense/);
  assert.match(staffHtml, /1 Pending/);
  assert.match(staffHtml, /Your Pending Submissions \(1\)/);
  assert.match(staffHtml, /Front brake pads/);
  assert.match(staffHtml, /Receipt/);

  const { TaxiExpensesPanel } = loadComp('apps/web/src/components/TaxiExpensesPanel.tsx');
  const adminExpensesHtml = renderToStaticMarkup(
    React.createElement(TaxiExpensesPanel, {
      expenses: [
        sampleExpenses[0],
        {
          ...sampleExpenses[1],
          category: 'Oil & Fluids',
          description: 'Pending synthetic oil change',
          submittedByLabel: 'Juan',
        },
        {
          id: 'exp-rejected',
          date: '2026-12-13',
          category: 'Other',
          amount: 400,
          description: 'Rejected duplicate receipt',
          status: 'rejected',
          submittedBy: 'staff_driver',
          reviewNote: 'Already logged under Dec 10',
          createdAt: '2026-12-13T09:00:00Z',
        },
      ],
      displayMonth: new Date(2026, 11, 1),
      latestOdometer: { date: '2026-12-09', reading: 125000, deltaKm: 400 },
      settings: {
        defaultBoundary: 1700,
        defaultCashbond: 100,
        pmsIntervalKm: 5000,
        lastPmsOdometer: 120000,
        ltoExpiry: null,
        franchiseExpiry: null,
        insuranceExpiry: null,
      },
      onStateChanged: () => {},
    })
  );
  assert.match(adminExpensesHtml, /Pending Review \(1\)/);
  assert.match(adminExpensesHtml, /by Juan/);
  assert.match(adminExpensesHtml, /View Receipt Photo/);
  assert.match(adminExpensesHtml, /Also update Last Oil Change \/ PMS to/);
  assert.match(adminExpensesHtml, /Admin note \(optional, visible to staff\)/);
  assert.match(adminExpensesHtml, /Approve/);
  assert.match(adminExpensesHtml, /Reject/);
  assert.doesNotMatch(adminExpensesHtml, /Rejected duplicate receipt/);
});

test('Staff upgrades: Recent Decisions, PMS/Renewal badges, Driver-scoped logins, Quick Issue chips, and Cashbond Statement Copy', async () => {
  const authPath = path.join(REPO_ROOT, 'apps/server/dist/auth.js');
  const { parseStaffAccountsEnv } = await import(pathToFileURL(authPath).href);

  const jsonParsed = parseStaffAccountsEnv(
    JSON.stringify([
      { username: 'driver_juan', password: 'secret', driver: 'Juan Dela Cruz' },
      { username: 'driver_pedro', password: 'pw2', driver: 'drv-2' },
    ])
  );
  assert.equal(jsonParsed.length, 2);
  assert.equal(jsonParsed[0].username, 'driver_juan');
  assert.equal(jsonParsed[0].driver, 'Juan Dela Cruz');

  const csvParsed = parseStaffAccountsEnv('juan:pass1:Juan Dela Cruz, pedro:pass2:drv-2');
  assert.equal(csvParsed.length, 2);
  assert.equal(csvParsed[1].username, 'pedro');
  assert.equal(csvParsed[1].driver, 'drv-2');

  const taxiUtilsPath = path.join(REPO_ROOT, 'apps/server/dist/taxiUtils.js');
  const {
    buildPublicTaxiState,
    calculateExpenseSummary,
    resolveScopedDriver,
  } = await import(pathToFileURL(taxiUtilsPath).href);

  const drivers = [
    {
      id: 'drv-1',
      name: 'Juan Dela Cruz',
      initialCashbond: 1000,
      cashbondCap: 5000,
      color: 'amber',
      deductions: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'drv-2',
      name: 'Pedro Santos',
      initialCashbond: 500,
      cashbondCap: 5000,
      color: 'sky',
      deductions: [{ id: 'd-1', date: '2026-12-05', amount: 200, reason: 'Private', type: 'deduction' }],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];
  assert.equal(resolveScopedDriver(drivers, 'juan dela cruz')?.id, 'drv-1');
  assert.equal(resolveScopedDriver(drivers, 'drv-2')?.id, 'drv-2');

  const days = [
    {
      date: '2026-12-09', // Wednesday
      driverId: null,
      driverName: null,
      boundary: 0,
      cashbond: 0,
      note: '',
      odometerReading: 124600,
      wednesdayNotes: [],
      updatedAt: '2026-12-09T08:00:00Z',
    },
    {
      date: '2026-12-10', // Thursday - Juan
      driverId: 'drv-1',
      driverName: 'Juan Dela Cruz',
      boundary: 1700,
      cashbond: 100,
      note: 'Admin note',
      updatedAt: '2026-12-10T18:00:00Z',
    },
    {
      date: '2026-12-11', // Friday - Pedro
      driverId: 'drv-2',
      driverName: 'Pedro Santos',
      boundary: 1700,
      cashbond: 100,
      note: '',
      updatedAt: '2026-12-11T18:00:00Z',
    },
  ];

  const expenses = [
    {
      id: 'exp-admin-only',
      date: '2026-12-08',
      category: 'Maintenance',
      amount: 1500,
      description: 'Admin private repair',
      status: 'approved',
      createdAt: '2026-12-08T10:00:00Z',
    },
    {
      id: 'exp-juan-approved-adj',
      date: '2026-12-10',
      category: 'Tires & Brakes',
      amount: 850,
      submittedAmount: 1000,
      description: 'Brake pads',
      status: 'approved',
      submittedBy: 'driver_juan',
      submittedByLabel: 'Juan Dela Cruz',
      reviewedAt: '2026-12-10T12:00:00Z',
      reviewNote: 'Matched shop receipt',
      createdAt: '2026-12-10T09:00:00Z',
    },
    {
      id: 'exp-juan-rejected',
      date: '2026-12-11',
      category: 'Other',
      amount: 300,
      submittedAmount: 300,
      description: 'Car wash',
      status: 'rejected',
      submittedBy: 'driver_juan',
      reviewedAt: '2026-12-11T12:00:00Z',
      reviewNote: 'Personal expense',
      createdAt: '2026-12-11T09:00:00Z',
    },
  ];

  const settings = {
    defaultBoundary: 1700,
    defaultCashbond: 100,
    pmsIntervalKm: 5000,
    lastPmsOdometer: 120000,
    ltoExpiry: '2026-12-30',
    franchiseExpiry: null,
    insuranceExpiry: null,
  };

  const scopedPublic = buildPublicTaxiState(
    drivers,
    days,
    expenses,
    'driver_juan',
    settings,
    'Juan Dela Cruz'
  );
  assert.equal(scopedPublic.drivers.length, 1);
  assert.equal(scopedPublic.drivers[0].id, 'drv-1');
  assert.equal(scopedPublic.scopedDriverId, 'drv-1');
  assert.ok(!scopedPublic.days.some((d) => d.driverId === 'drv-2'), 'Should hide other driver shifts');
  assert.ok(scopedPublic.days.some((d) => d.date === '2026-12-09'), 'Should keep Wednesday coding day');
  assert.equal(scopedPublic.reminders?.pmsIntervalKm, 5000);
  assert.equal(scopedPublic.reminders?.lastPmsOdometer, 120000);
  assert.equal(scopedPublic.reminders?.ltoExpiry, '2026-12-30');
  assert.equal(scopedPublic.expenses.length, 2, 'Should return staff recent decisions only');
  assert.ok(!scopedPublic.expenses.some((e) => e.id === 'exp-admin-only'));

  const summary = calculateExpenseSummary(expenses, '2026-12');
  assert.equal(summary.monthExpenses, 2350, 'Should include approved only and exclude rejected');

  const { buildTaxiMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );
  const csv = buildTaxiMonthlyCsv({
    displayMonth: new Date(2026, 11, 1),
    days: [],
    expenses,
  });
  assert.match(csv, /Total Expenses \(PHP\),2350/);
  assert.doesNotMatch(csv, /Car wash/);

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');

  function loadComp(relPath) {
    const tmpFile = path.join(
      REPO_ROOT,
      'apps/web',
      `.tmp-test-${path.basename(relPath, '.tsx')}-${Date.now()}.cjs`
    );
    execFileSync(
      esbuildBin,
      [
        path.join(REPO_ROOT, relPath),
        '--bundle',
        '--format=cjs',
        '--platform=node',
        '--jsx=automatic',
        '--external:react',
        '--external:react/jsx-runtime',
        '--external:react-dom',
        `--outfile=${tmpFile}`,
      ],
      { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
    );
    try {
      return webRequire(tmpFile);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  const { TaxiStaffMaintenancePanel } = loadComp(
    'apps/web/src/components/TaxiStaffMaintenancePanel.tsx'
  );
  const staffPanelHtml = renderToStaticMarkup(
    React.createElement(TaxiStaffMaintenancePanel, {
      expenses: scopedPublic.expenses,
      latestOdometer: { date: '2026-12-09', reading: 124600, deltaKm: 500 },
      settings,
      onStateChanged: () => {},
    })
  );
  assert.match(staffPanelHtml, /124,600 km/);
  assert.match(staffPanelHtml, /PMS due in 400 km/);
  assert.match(staffPanelHtml, /Recent Decisions \(2\)/);
  assert.match(staffPanelHtml, /Approved \(adjusted from ₱1,000\)/);
  assert.match(staffPanelHtml, /Matched shop receipt/);
  assert.match(staffPanelHtml, /Rejected/);
  assert.match(staffPanelHtml, /Personal expense/);

  const staffSrc = readRepoFile('apps/web/src/components/TaxiStaffMaintenancePanel.tsx');
  for (const chipLabel of [
    'Brake noise',
    'Tire / vulcanize',
    'AC / electrical',
    'Oil change',
    'Body / lights',
  ]) {
    assert.ok(staffSrc.includes(chipLabel), `Missing quick issue chip: ${chipLabel}`);
  }

  const { TaxiCashbondPanel } = loadComp('apps/web/src/components/TaxiCashbondPanel.tsx');
  const staffCashbondHtml = renderToStaticMarkup(
    React.createElement(TaxiCashbondPanel, {
      readOnly: true,
      drivers: [drivers[0]],
      days: [days[1]],
      expenses: [],
      displayMonth: new Date(2026, 11, 1),
      selectedDriverId: 'all',
      isLoading: false,
      onStateChanged: () => {},
    })
  );
  assert.match(staffCashbondHtml, /Copy Statement/);
  assert.doesNotMatch(staffCashbondHtml, /Net Profit/);
});

test('Weekly Wednesday Inspection Checklist: validation, public state preservation, CSV export, and modal rendering', async () => {
  const taxiUtilsPath = path.join(REPO_ROOT, 'apps/server/dist/taxiUtils.js');
  const {
    buildPublicTaxiState,
    parseWednesdayChecklist,
  } = await import(pathToFileURL(taxiUtilsPath).href);

  assert.equal(parseWednesdayChecklist(null), null);
  assert.equal(parseWednesdayChecklist({}), null);
  assert.equal(parseWednesdayChecklist({ oil: 'bad' }), 'invalid');
  assert.deepEqual(
    parseWednesdayChecklist({
      oil: 'ok',
      coolant: 'ok',
      tires: 'ok',
      brakes: 'issue',
      lightsAc: 'ok',
    }),
    { oil: 'ok', coolant: 'ok', tires: 'ok', brakes: 'issue', lightsAc: 'ok' }
  );

  const wedEntry = {
    date: '2026-12-09',
    driverId: null,
    driverName: null,
    boundary: 0,
    cashbond: 0,
    note: '',
    wednesdayNotes: [],
    wednesdayChecklist: {
      oil: 'ok',
      coolant: 'ok',
      tires: 'ok',
      brakes: 'issue',
      lightsAc: 'ok',
      updatedBy: 'Juan Dela Cruz',
      updatedAt: '2026-12-09T09:00:00Z',
    },
    odometerReading: 124600,
    updatedAt: '2026-12-09T09:00:00Z',
  };

  const publicState = buildPublicTaxiState([], [wedEntry]);
  assert.equal(publicState.days.length, 1);
  assert.equal(publicState.days[0].wednesdayChecklist?.brakes, 'issue');
  assert.equal(publicState.days[0].wednesdayChecklist?.updatedBy, 'Juan Dela Cruz');

  const { buildTaxiMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );
  const csv = buildTaxiMonthlyCsv({
    displayMonth: new Date(2026, 11, 1),
    days: [wedEntry],
    expenses: [],
  });
  assert.match(csv, /Checklist: 4 OK, Issue: Brakes/);

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /\/taxi\/wednesday\/:date\/checklist/);

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(REPO_ROOT, 'apps/web', `.tmp-test-TaxiDayModal-${Date.now()}.cjs`);
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, 'apps/web/src/components/TaxiDayModal.tsx'),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    const { TaxiDayModal } = webRequire(tmpFile);
    const modalHtml = renderToStaticMarkup(
      React.createElement(TaxiDayModal, {
        isOpen: true,
        readOnly: true,
        dateIso: '2026-12-09',
        existingEntry: wedEntry,
        drivers: [],
        driverBalances: new Map(),
        dayExpenses: [],
        defaultBoundary: 1700,
        defaultCashbond: 100,
        onClose: () => {},
        onSaved: () => {},
      })
    );
    assert.match(modalHtml, /Weekly Inspection/);
    assert.match(modalHtml, /4\/5 OK/);
    assert.match(modalHtml, /1 issue/);
    assert.match(modalHtml, /Oil level/);
    assert.match(modalHtml, /Coolant/);
    assert.match(modalHtml, /Tires/);
    assert.match(modalHtml, /Brakes/);
    assert.match(modalHtml, /Lights \/ AC/);
    assert.match(modalHtml, /by Juan Dela Cruz/);
    assert.match(modalHtml, /All OK/);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('In-App Staff Account Manager: scrypt hashing, instant session revocation, dynamic driver scope, routes, and modal render', async () => {
  const authPath = path.join(REPO_ROOT, 'apps/server/dist/auth.js');
  const {
    hashStaffPassword,
    verifyStaffPassword,
    createSessionToken,
    verifySessionToken,
    validateSessionAgainstDb,
  } = await import(pathToFileURL(authPath).href);

  const hash = await hashStaffPassword('driverPass123');
  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyStaffPassword('driverPass123', hash), true);
  assert.equal(await verifyStaffPassword('wrongPass', hash), false);

  const secret = 'test-session-secret-key';
  const token = createSessionToken('driver_juan', secret, 'viewer', 60_000, 'drv-1', {
    sid: 'staff-1',
    v: 1,
  });
  const parsed = verifySessionToken(token, secret);
  assert.ok(parsed);
  assert.equal(parsed.u, 'driver_juan');
  assert.equal(parsed.r, 'viewer');
  assert.equal(parsed.sid, 'staff-1');
  assert.equal(parsed.v, 1);

  // Active account with matching tokenVersion passes and reflects latest driverId
  const activeResult = await validateSessionAgainstDb(parsed, async () => ({
    id: 'staff-1',
    username: 'driver_juan',
    usernameLower: 'driver_juan',
    passwordHash: hash,
    driverId: 'drv-2',
    active: true,
    tokenVersion: 1,
    lastLoginAt: null,
    createdAt: '2026-12-16T00:00:00Z',
    updatedAt: '2026-12-16T00:00:00Z',
  }));
  assert.ok(activeResult);
  assert.equal(activeResult.d, 'drv-2');

  // Disabled account is immediately revoked
  const disabledResult = await validateSessionAgainstDb(parsed, async () => ({
    id: 'staff-1',
    username: 'driver_juan',
    usernameLower: 'driver_juan',
    passwordHash: hash,
    driverId: 'drv-1',
    active: false,
    tokenVersion: 1,
    lastLoginAt: null,
    createdAt: '2026-12-16T00:00:00Z',
    updatedAt: '2026-12-16T00:00:00Z',
  }));
  assert.equal(disabledResult, null);

  // Password reset (incremented tokenVersion) immediately revokes old cookie
  const resetResult = await validateSessionAgainstDb(parsed, async () => ({
    id: 'staff-1',
    username: 'driver_juan',
    usernameLower: 'driver_juan',
    passwordHash: hash,
    driverId: 'drv-1',
    active: true,
    tokenVersion: 2,
    lastLoginAt: null,
    createdAt: '2026-12-16T00:00:00Z',
    updatedAt: '2026-12-16T00:00:00Z',
  }));
  assert.equal(resetResult, null);

  // Deleted account immediately revokes old cookie
  const deletedResult = await validateSessionAgainstDb(parsed, async () => null);
  assert.equal(deletedResult, null);

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /router\.get\('\/taxi\/staff'/);
  assert.match(routesSrc, /router\.post\('\/taxi\/staff'/);
  assert.match(routesSrc, /router\.patch\('\/taxi\/staff\/:id'/);
  assert.match(routesSrc, /router\.delete\('\/taxi\/staff\/:id'/);

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(REPO_ROOT, 'apps/web', `.tmp-test-TaxiStaffAccountsModal-${Date.now()}.cjs`);
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, 'apps/web/src/components/TaxiStaffAccountsModal.tsx'),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    const { TaxiStaffAccountsModal } = webRequire(tmpFile);
    const html = renderToStaticMarkup(
      React.createElement(TaxiStaffAccountsModal, {
        isOpen: true,
        drivers: [
          {
            id: 'drv-1',
            name: 'Juan Dela Cruz',
            initialCashbond: 0,
            cashbondCap: null,
            deductions: [],
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        onClose: () => {},
      })
    );
    assert.match(html, /Staff Accounts/);
    assert.match(html, /Add Staff Login/);
    assert.match(html, /Admin login stays in Vercel env vars for lockout safety/);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('Taxi Petty Cash: balance math, paymentSource validation, CSV export, routes wiring, and panel render', async () => {
  const taxiUtilsPath = path.join(REPO_ROOT, 'apps/server/dist/taxiUtils.js');
  const {
    calculatePettyCashSummary,
    parseTaxiExpensePaymentSource,
  } = await import(pathToFileURL(taxiUtilsPath).href);

  assert.equal(parseTaxiExpensePaymentSource(undefined), 'owner');
  assert.equal(parseTaxiExpensePaymentSource('owner'), 'owner');
  assert.equal(parseTaxiExpensePaymentSource('petty_cash'), 'petty_cash');
  assert.equal(parseTaxiExpensePaymentSource('cash'), 'invalid');

  const entries = [
    {
      id: 'pc-1',
      date: '2026-12-01',
      type: 'topup',
      amount: 2000,
      note: 'Opening float',
      createdAt: '2026-12-01T08:00:00Z',
    },
    {
      id: 'pc-2',
      date: '2026-12-05',
      type: 'withdrawal',
      amount: 300,
      note: 'Returned spare cash',
      createdAt: '2026-12-05T08:00:00Z',
    },
    {
      id: 'pc-3',
      date: '2026-12-06',
      type: 'adjustment',
      amount: -50,
      note: 'Count variance',
      createdAt: '2026-12-06T08:00:00Z',
    },
  ];

  const expenses = [
    {
      id: 'exp-pc-approved',
      date: '2026-12-07',
      category: 'Tires & Brakes',
      amount: 1200,
      description: 'Tire vulcanize + valve',
      status: 'approved',
      paymentSource: 'petty_cash',
      createdAt: '2026-12-07T09:00:00Z',
    },
    {
      id: 'exp-pc-pending',
      date: '2026-12-08',
      category: 'Maintenance',
      amount: 500,
      description: 'Pending wiper blades',
      status: 'pending',
      paymentSource: 'petty_cash',
      createdAt: '2026-12-08T09:00:00Z',
    },
    {
      id: 'exp-owner',
      date: '2026-12-09',
      category: 'Oil & Fluids',
      amount: 2200,
      description: 'Synthetic oil change',
      status: 'approved',
      paymentSource: 'owner',
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];

  // 2000 - 300 - 50 - 1200 = 450 (pending 500 and owner 2200 excluded) => lowBalance at threshold 500
  const summary = calculatePettyCashSummary(entries, expenses, 500);
  assert.equal(summary.totalTopups, 2000);
  assert.equal(summary.totalWithdrawals, 300);
  assert.equal(summary.totalAdjustments, -50);
  assert.equal(summary.totalSpent, 1200);
  assert.equal(summary.balance, 450);
  assert.equal(summary.lowBalance, true);
  assert.equal(summary.negative, false);

  // Negative balance state
  const negSummary = calculatePettyCashSummary(entries, [
    ...expenses,
    {
      id: 'exp-pc-over',
      date: '2026-12-10',
      category: 'Maintenance',
      amount: 600,
      description: 'Battery terminal',
      status: 'approved',
      paymentSource: 'petty_cash',
      createdAt: '2026-12-10T09:00:00Z',
    },
  ], 500);
  assert.equal(negSummary.balance, -150);
  assert.equal(negSummary.negative, true);
  assert.equal(negSummary.lowBalance, false);

  // CSV export includes Payment Source column and Petty Cash Balance summary row
  const { buildTaxiMonthlyCsv } = await importBundledWebModule(
    'apps/web/src/utils/exportTaxiCsv.ts'
  );
  const csv = buildTaxiMonthlyCsv({
    displayMonth: new Date(2026, 11, 1),
    days: [],
    expenses,
    pettyCash: entries,
  });
  assert.match(csv, /Date,Category,Payment Source,Description,Amount \(PHP\)/);
  assert.match(csv, /2026-12-07,Tires & Brakes,Petty Cash,Tire vulcanize \+ valve,1200/);
  assert.match(csv, /2026-12-09,Oil & Fluids,Owner,Synthetic oil change,2200/);
  assert.match(csv, /Petty Cash Balance \(PHP\),450/);

  // Server routes wiring
  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /router\.post\('\/taxi\/petty-cash'/);
  assert.match(routesSrc, /router\.delete\('\/taxi\/petty-cash\/:id'/);
  assert.match(routesSrc, /pettyCashLowThreshold/);
  assert.match(routesSrc, /parseTaxiExpensePaymentSource/);

  // Functional React SSR render of TaxiPettyCashPanel
  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(REPO_ROOT, 'apps/web', `.tmp-test-TaxiPettyCashPanel-${Date.now()}.cjs`);
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, 'apps/web/src/components/TaxiPettyCashPanel.tsx'),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    const { TaxiPettyCashPanel } = webRequire(tmpFile);
    const html = renderToStaticMarkup(
      React.createElement(TaxiPettyCashPanel, {
        entries,
        expenses,
        lowThreshold: 500,
        onStateChanged: () => {},
      })
    );
    assert.match(html, /Petty Cash/);
    assert.match(html, /₱450/);
    assert.match(html, /Low alert/);
    assert.match(html, /Top Up/);
    assert.match(html, /Withdraw/);
    assert.match(html, /Adjust/);
    assert.match(html, /Tire vulcanize \+ valve/);
    assert.match(html, /Linked/);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('Oil change odometer forecast: pace projection, overdue/soon tones, single-reading fallback, and panel SSR', async () => {
  const { computeOilChangeForecast, formatOilChangeEta } = await importBundledWebModule(
    'apps/web/src/utils/taxiOilChangeForecast.ts'
  );

  // 3 weekly Wednesday readings: 700 km/week = 100 km/day pace
  // Last oil change at 120,000 km + 5,000 km interval = due at 125,000 km
  // Latest reading 123,600 km on 2026-12-16 => 1,400 km remaining => 14 days => 2026-12-30
  const okForecast = computeOilChangeForecast({
    readings: [
      { date: '2026-12-02', reading: 122200 },
      { date: '2026-12-09', reading: 122900 },
      { date: '2026-12-16', reading: 123600 },
    ],
    lastPmsOdometer: 120000,
    pmsIntervalKm: 5000,
    today: new Date(2026, 11, 16), // Dec 16, 2026
  });
  assert.ok(okForecast, 'Expected forecast for valid readings');
  assert.equal(okForecast.nextDueKm, 125000);
  assert.equal(okForecast.kmSinceLastPms, 3600);
  assert.equal(okForecast.remainingKm, 1400);
  assert.equal(okForecast.progressPct, 72);
  assert.equal(okForecast.avgKmPerDay, 100);
  assert.equal(okForecast.avgKmPerWeek, 700);
  assert.equal(okForecast.estimatedDateIso, '2026-12-30');
  assert.equal(okForecast.daysUntilDue, 14);
  assert.equal(okForecast.tone, 'ok');
  assert.equal(formatOilChangeEta(okForecast), 'Est. Dec 30 (~14d · 1,400 km left)');

  // Soon tone when <= 10 days away even if > 500 km left
  const soonForecast = computeOilChangeForecast({
    readings: [
      { date: '2026-12-09', reading: 123700 },
      { date: '2026-12-16', reading: 124400 },
    ],
    lastPmsOdometer: 120000,
    pmsIntervalKm: 5000,
    today: new Date(2026, 11, 16),
  });
  assert.ok(soonForecast);
  assert.equal(soonForecast.remainingKm, 600);
  assert.equal(soonForecast.daysUntilDue, 6);
  assert.equal(soonForecast.tone, 'soon');

  // Overdue tone when odometer exceeds nextDueKm
  const overdueForecast = computeOilChangeForecast({
    readings: [
      { date: '2026-12-09', reading: 124500 },
      { date: '2026-12-16', reading: 125250 },
    ],
    lastPmsOdometer: 120000,
    pmsIntervalKm: 5000,
    today: new Date(2026, 11, 16),
  });
  assert.ok(overdueForecast);
  assert.equal(overdueForecast.remainingKm, -250);
  assert.equal(overdueForecast.progressPct, 100);
  assert.equal(overdueForecast.tone, 'overdue');
  assert.equal(formatOilChangeEta(overdueForecast), 'Overdue by 250 km');

  // Single reading fallback: computes km remaining & progress without date estimate
  const singleReading = computeOilChangeForecast({
    readings: [{ date: '2026-12-16', reading: 123000 }],
    lastPmsOdometer: 120000,
    pmsIntervalKm: 5000,
    today: new Date(2026, 11, 16),
  });
  assert.ok(singleReading);
  assert.equal(singleReading.remainingKm, 2000);
  assert.equal(singleReading.estimatedDateIso, null);
  assert.equal(singleReading.avgKmPerWeek, null);
  assert.equal(formatOilChangeEta(singleReading), 'At 125,000 km (2,000 km left)');

  // SSR render of TaxiExpensesPanel with forecast card
  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(
    REPO_ROOT,
    'apps/web',
    `.tmp-test-TaxiExpensesForecast-${Date.now()}.cjs`
  );
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, 'apps/web/src/components/TaxiExpensesPanel.tsx'),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    const { TaxiExpensesPanel } = webRequire(tmpFile);
    const html = renderToStaticMarkup(
      React.createElement(TaxiExpensesPanel, {
        expenses: [],
        displayMonth: new Date(2026, 11, 1),
        latestOdometer: { date: '2026-12-16', reading: 123600, deltaKm: 700 },
        settings: {
          defaultBoundary: 1700,
          defaultCashbond: 100,
          pmsIntervalKm: 5000,
          lastPmsOdometer: 120000,
          ltoExpiry: null,
          franchiseExpiry: null,
          insuranceExpiry: null,
        },
        oilChangeForecast: okForecast,
        onStateChanged: () => {},
      })
    );
    assert.match(html, /Next Oil Change/);
    assert.match(html, /at 125,000 km/);
    assert.match(html, /Est\. Dec 30 \(~14d · 1,400 km left\)/);
    assert.match(html, /Pace: ~700 km\/wk \(~100 km\/day\)/);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }

  // Calendar pinning + modal callout wiring
  const plannerSrc = readRepoFile('apps/web/src/components/TaxiPlanner.tsx');
  assert.match(plannerSrc, /oilChangeMarkerDateIso/, 'Expected oilChangeMarkerDateIso in TaxiPlanner');
  assert.match(plannerSrc, /Est\. Oil Change/, 'Expected Est. Oil Change badge on calendar cells');
  assert.match(plannerSrc, /isProjectedOilChangeDate=/, 'Expected isProjectedOilChangeDate passed to TaxiDayModal');

  const dayModalSrc = readRepoFile('apps/web/src/components/TaxiDayModal.tsx');
  assert.match(dayModalSrc, /Projected Oil Change Date/, 'Expected Projected Oil Change Date banner in TaxiDayModal');

  // Upgraded LoginScreen source checks (Option B: Split-Screen Showcase, minimal text)
  const loginSrc = readRepoFile('apps/web/src/components/LoginScreen.tsx');
  assert.match(loginSrc, /PROPERTY_BACKDROPS/, 'Expected crossfading property backdrops in LoginScreen');
  assert.match(loginSrc, /md:grid-cols-2/, 'Expected split-screen layout in LoginScreen');
  assert.match(loginSrc, /Show password/, 'Expected show/hide password toggle in LoginScreen');
  assert.match(loginSrc, /Caps Lock is on/, 'Expected Caps Lock warning in LoginScreen');
  assert.doesNotMatch(loginSrc, /Encrypted session/, 'Should not render unnecessary footer text');
  assert.doesNotMatch(loginSrc, /Good afternoon/, 'Should not render unnecessary greeting text');
});
