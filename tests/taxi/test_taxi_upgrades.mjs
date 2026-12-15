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
