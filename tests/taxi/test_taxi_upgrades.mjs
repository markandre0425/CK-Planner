import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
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
