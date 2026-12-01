import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Tabs, Tab, Alert,
  Table, TableBody, TableCell, TableHead, TableRow, TableContainer, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Stack, Checkbox,
  FormControlLabel, LinearProgress,
} from '@mui/material';
import {
  UploadFile as UploadIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Add as AddIcon,
  Refresh as RefreshIcon,
  AutoAwesome as AiIcon,
} from '@mui/icons-material';
import { StatCard } from '../components/StatCard';
import {
  BUDGET_ITEM_TYPES, apiError, currentMonth, rand,
  getBudgetSummary, getBudgetItems, createBudgetItem, updateBudgetItem, deleteBudgetItem,
  getBankTransactions, setTransactionCategory, deleteBankTransaction, recategoriseTransactions,
  importBankStatement, seedBudget, getDebts, createDebt, updateDebt, deleteDebt,
} from '../api/lifePlan';
import { readPdfStatement, rowsToCsv, PdfPasswordError } from '../lib/pdfStatement';
import { aiSortTransactions } from '../api/ai';
import type {
  BudgetSummary, BudgetItem, BudgetItemType, BankTransaction, StatementImportResult, Debt,
} from '../api/lifePlan';

const TYPE_COLOR: Record<BudgetItemType, 'success' | 'default' | 'error' | 'warning' | 'info'> = {
  Income: 'success',
  'Fixed cost': 'default',
  Debt: 'error',
  Living: 'warning',
  Savings: 'info',
};

interface ItemForm {
  _id?: string;
  name: string;
  type: BudgetItemType;
  amount: string;
  keywords: string;
  notes: string;
}

const emptyItem: ItemForm = { name: '', type: 'Living', amount: '', keywords: '', notes: '' };

interface DebtForm {
  _id?: string;
  name: string;
  balance: string;
  interestRate: string;
  monthlyPayment: string;
  payFromPayout: string;
  notes: string;
  settled: boolean;
}

const emptyDebt: DebtForm = {
  name: '', balance: '', interestRate: '', monthlyPayment: '', payFromPayout: '', notes: '', settled: false,
};

export function Budget() {
  const [tab, setTab] = useState(0);
  const [month, setMonth] = useState(currentMonth());
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [txs, setTxs] = useState<BankTransaction[]>([]);
  const [onlyUncategorised, setOnlyUncategorised] = useState(false);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<StatementImportResult | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [pdfAsk, setPdfAsk] = useState<{ file: File; wrong: boolean } | null>(null);
  const [pdfPassword, setPdfPassword] = useState('');
  const [sorting, setSorting] = useState(false);
  const [itemForm, setItemForm] = useState<ItemForm | null>(null);
  const [debtForm, setDebtForm] = useState<DebtForm | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, i, t, d] = await Promise.all([
        getBudgetSummary(month),
        getBudgetItems(),
        getBankTransactions(month, onlyUncategorised),
        getDebts(),
      ]);
      setSummary(s);
      setItems(i);
      setTxs(t);
      setDebts(d);
    } catch (e) {
      setError(apiError(e, 'Failed to load the budget'));
    } finally {
      setLoading(false);
    }
  }, [month, onlyUncategorised]);

  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      setError(null);
      await fn();
      if (done) setNotice(done);
      await load();
    } catch (e) {
      setError(apiError(e));
    }
  };

  const onImport = async (file: File | undefined, password?: string) => {
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    setPdfNote(null);
    try {
      setError(null);
      let upload = file;
      let note: string | null = null;
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        // PDFs are read here in the browser and sent on as plain rows,
        // so the PDF and its password never leave this device.
        let parsed;
        try {
          parsed = await readPdfStatement(file, password);
        } catch (e) {
          if (e instanceof PdfPasswordError) {
            setPdfAsk({ file, wrong: e.incorrect });
            return;
          }
          throw e;
        }
        if (!parsed.rows.length) {
          throw new Error('No transactions found in this PDF. If your bank offers a CSV or Excel download, try that instead.');
        }
        upload = new File([rowsToCsv(parsed.rows)], file.name, { type: 'text/csv' });
        note = `Read ${parsed.rows.length} line${parsed.rows.length === 1 ? '' : 's'} from ${parsed.pages} PDF page${parsed.pages === 1 ? '' : 's'}.`
          + (parsed.guessed
            ? ` ${parsed.guessed} had no running balance to check, so confirm whether they were money in or out on the Transactions tab.`
            : '');
      }
      const r = await importBankStatement(upload);
      setImportResult(r);
      setPdfNote(note);
      // Jump to the month the statement ends in, so the new lines show.
      if (r.to) setMonth(r.to.slice(0, 7));
      await load();
    } catch (e) {
      setError(apiError(e, 'Import failed'));
    } finally {
      setImporting(false);
    }
  };

  const saveItem = async () => {
    if (!itemForm) return;
    const data = {
      name: itemForm.name,
      type: itemForm.type,
      amount: Number(itemForm.amount) || 0,
      keywords: itemForm.keywords,
      notes: itemForm.notes,
    };
    await run(() => (itemForm._id ? updateBudgetItem(itemForm._id, data) : createBudgetItem(data)));
    setItemForm(null);
  };

  const saveDebt = async () => {
    if (!debtForm) return;
    const data = {
      name: debtForm.name,
      balance: Number(debtForm.balance) || 0,
      interestRate: Number(debtForm.interestRate) || 0,
      monthlyPayment: Number(debtForm.monthlyPayment) || 0,
      payFromPayout: Number(debtForm.payFromPayout) || 0,
      notes: debtForm.notes,
      settled: debtForm.settled,
    };
    await run(() => (debtForm._id ? updateDebt(debtForm._id, data) : createDebt(data)));
    setDebtForm(null);
  };

  const empty = !loading && items.length === 0 && debts.length === 0;

  const debtTotals = debts.reduce(
    (s, d) => ({
      balance: s.balance + d.balance,
      payout: s.payout + d.payFromPayout,
      left: s.left + d.leftOwing,
    }),
    { balance: 0, payout: 0, left: 0 }
  );

  return (
    <Box>
      <Typography variant="h4" gutterBottom>Budget</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Your own monthly money in rand: the plan, what your bank statements show, and the debt plan.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {empty && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => run(seedBudget, 'Starting figures loaded.')}>
              Load my figures
            </Button>
          }
        >
          Your budget is empty. Load the figures from your plan (income, costs and the debt plan), then edit them as things change.
        </Alert>
      )}

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' } }}>
          <TextField
            label="Month"
            type="month"
            size="small"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentMonth())}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Button
            variant="contained"
            component="label"
            startIcon={<UploadIcon />}
            disabled={importing}
          >
            {importing ? 'Importing…' : 'Import bank statement'}
            <input
              hidden
              type="file"
              accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf"
              onChange={(e) => {
                onImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </Button>
          <Typography variant="caption" color="text.secondary">
            PDF statement, or CSV / Excel export, from your bank (Capitec, FNB, Standard Bank, Absa, Nedbank…). Re-importing the same statement never doubles lines.
          </Typography>
        </Stack>
        {importResult && (
          <Alert severity={importResult.inserted ? 'success' : 'info'} sx={{ mt: 2 }} onClose={() => setImportResult(null)}>
            {importResult.inserted} new transaction{importResult.inserted === 1 ? '' : 's'} from {importResult.from} to {importResult.to}
            {importResult.duplicates ? `, ${importResult.duplicates} already imported` : ''}.
            {' '}{importResult.categorised} matched a budget item
            {importResult.uncategorised ? `, ${importResult.uncategorised} need a category (Transactions tab)` : ''}.
            {importResult.parseErrors.length > 0 && ` ${importResult.parseErrors.length} line(s) could not be read.`}
            {pdfNote && ` ${pdfNote}`}
          </Alert>
        )}
      </Paper>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab label="Plan vs actual" />
        <Tab label={`Transactions${summary?.uncategorisedCount ? ` (${summary.uncategorisedCount} to sort)` : ''}`} />
        <Tab label="Debt plan" />
      </Tabs>

      {tab === 0 && summary && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard label="Planned income" value={rand(summary.plannedIncome)} sub={`Actual in: ${rand(summary.actualIn)}`} accent="success.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard label="Planned costs" value={rand(summary.plannedCosts)} sub={`Actual out: ${rand(summary.actualOut)}`} accent="warning.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard
                label="Left over (plan)"
                value={rand(summary.plannedLeftOver)}
                sub={summary.transactionCount ? `Statement shows ${rand(summary.actualLeftOver)}` : 'Import a statement to compare'}
                accent={summary.plannedLeftOver < 0 ? 'error.main' : 'primary.main'}
              />
            </Grid>
          </Grid>

          {summary.uncategorisedOut > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {rand(summary.uncategorisedOut, true)} of spending this month isn&apos;t matched to a budget item yet. Sort it on the Transactions tab, or add keywords to an item.
            </Alert>
          )}

          <Paper>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 2, gap: 1, flexWrap: 'wrap' }}>
              <Typography variant="h6">Budget items</Typography>
              <Stack direction="row" spacing={1}>
                <Button size="small" startIcon={<RefreshIcon />} onClick={() => run(async () => {
                  const r = await recategoriseTransactions();
                  setNotice(`Re-matched transactions: ${r.changed} changed.`);
                })}>
                  Re-match
                </Button>
                <Button size="small" startIcon={<AiIcon />} disabled={sorting} onClick={async () => {
                  setSorting(true);
                  await run(async () => {
                    const r = await aiSortTransactions();
                    setNotice(r.checked
                      ? `AI sorted ${r.filed} of ${r.checked} unsorted transactions${r.keywordsAdded ? ` and added ${r.keywordsAdded} keyword${r.keywordsAdded === 1 ? '' : 's'} so future statements sort themselves` : ''}.`
                      : 'Nothing to sort: every transaction already has a category.');
                  });
                  setSorting(false);
                }}>
                  {sorting ? 'Sorting…' : 'Sort with AI'}
                </Button>
                <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setItemForm({ ...emptyItem })}>
                  Add item
                </Button>
              </Stack>
            </Box>
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Item</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell align="right">Planned</TableCell>
                    <TableCell align="right">Actual</TableCell>
                    <TableCell align="right">Difference</TableCell>
                    <TableCell>Notes</TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {summary.items.map((i) => {
                    const over = i.type !== 'Income' && i.actual > i.amount && i.amount > 0;
                    return (
                      <TableRow key={i._id} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{i.name}</TableCell>
                        <TableCell><Chip size="small" label={i.type} color={TYPE_COLOR[i.type]} variant="outlined" /></TableCell>
                        <TableCell align="right">{rand(i.amount, true)}</TableCell>
                        <TableCell align="right">{i.actual ? rand(i.actual, true) : '—'}</TableCell>
                        <TableCell align="right" sx={{ color: over ? 'error.main' : undefined }}>
                          {i.actual ? rand(i.difference, true) : '—'}
                        </TableCell>
                        <TableCell sx={{ minWidth: 200, color: 'text.secondary' }}>{i.notes || '—'}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <IconButton size="small" aria-label="Edit" onClick={() => setItemForm({
                            _id: i._id, name: i.name, type: i.type, amount: String(i.amount),
                            keywords: i.keywords.join(', '), notes: i.notes ?? '',
                          })}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" aria-label="Delete" onClick={() => {
                            if (window.confirm(`Delete "${i.name}"? Its transactions become uncategorised.`)) {
                              run(() => deleteBudgetItem(i._id));
                            }
                          }}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {summary.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>No budget items yet.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </>
      )}

      {tab === 1 && (
        <Paper>
          <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="h6">Transactions — {month}</Typography>
            <FormControlLabel
              control={<Checkbox checked={onlyUncategorised} onChange={(e) => setOnlyUncategorised(e.target.checked)} />}
              label="Only uncategorised"
            />
          </Box>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>Budget item</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {txs.map((t) => (
                  <TableRow key={t._id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{new Date(t.date).toLocaleDateString('en-ZA')}</TableCell>
                    <TableCell sx={{ minWidth: 220 }}>{t.description}</TableCell>
                    <TableCell align="right" sx={{ color: t.amount > 0 ? 'success.main' : undefined, whiteSpace: 'nowrap' }}>
                      {rand(t.amount, true)}
                    </TableCell>
                    <TableCell sx={{ minWidth: 200 }}>
                      <TextField
                        select
                        size="small"
                        fullWidth
                        value={t.budgetItem ?? ''}
                        onChange={(e) => run(() => setTransactionCategory(t._id, e.target.value || null))}
                        error={!t.budgetItem}
                      >
                        <MenuItem value=""><em>Uncategorised</em></MenuItem>
                        {items.map((i) => (
                          <MenuItem key={i._id} value={i._id}>{i.name}</MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <IconButton size="small" aria-label="Delete" onClick={() => {
                        if (window.confirm('Delete this transaction?')) run(() => deleteBankTransaction(t._id));
                      }}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {txs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      No transactions for this month. Import a bank statement above.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          {txs.some((t) => !t.budgetItem) && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 2 }}>
              Tip: add a word from the description (e.g. &quot;checkers&quot;) to a budget item&apos;s keywords, then press Re-match, so future imports sort themselves.
            </Typography>
          )}
        </Paper>
      )}

      {tab === 2 && (
        <Paper>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 2, flexWrap: 'wrap', gap: 1 }}>
            <Box>
              <Typography variant="h6">Debt plan</Typography>
              <Typography variant="body2" color="text.secondary">
                Highest interest first. Total {rand(debtTotals.balance)} · paid from payout {rand(debtTotals.payout, true)} · left {rand(debtTotals.left, true)}
              </Typography>
            </Box>
            <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setDebtForm({ ...emptyDebt })}>
              Add debt
            </Button>
          </Box>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Debt</TableCell>
                  <TableCell align="right">Balance</TableCell>
                  <TableCell align="right">Rate</TableCell>
                  <TableCell align="right">From payout</TableCell>
                  <TableCell align="right">Left owing</TableCell>
                  <TableCell align="right">Repay 24 mo</TableCell>
                  <TableCell align="right">Repay 36 mo</TableCell>
                  <TableCell>Notes</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {debts.map((d) => (
                  <TableRow key={d._id} hover sx={{ opacity: d.settled ? 0.55 : 1 }}>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {d.name} {d.settled && <Chip size="small" label="Settled" color="success" sx={{ ml: 1 }} />}
                    </TableCell>
                    <TableCell align="right">{rand(d.balance, true)}</TableCell>
                    <TableCell align="right">{d.interestRate}%</TableCell>
                    <TableCell align="right">{rand(d.payFromPayout, true)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{rand(d.leftOwing, true)}</TableCell>
                    <TableCell align="right">{d.leftOwing ? rand(d.repayment24) : '—'}</TableCell>
                    <TableCell align="right">{d.leftOwing ? rand(d.repayment36) : '—'}</TableCell>
                    <TableCell sx={{ minWidth: 200, color: 'text.secondary' }}>{d.notes || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <IconButton size="small" aria-label="Edit" onClick={() => setDebtForm({
                        _id: d._id, name: d.name, balance: String(d.balance), interestRate: String(d.interestRate),
                        monthlyPayment: String(d.monthlyPayment), payFromPayout: String(d.payFromPayout),
                        notes: d.notes ?? '', settled: d.settled,
                      })}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" aria-label="Delete" onClick={() => {
                        if (window.confirm(`Delete "${d.name}"?`)) run(() => deleteDebt(d._id));
                      }}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {debts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} align="center" sx={{ py: 4, color: 'text.secondary' }}>No debts listed.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {/* Budget item dialog */}
      <Dialog open={!!pdfAsk} onClose={() => { setPdfAsk(null); setPdfPassword(''); }} fullWidth maxWidth="xs">
        <DialogTitle>Statement password</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {pdfAsk?.wrong
              ? 'That password did not open the PDF. Try again.'
              : 'This statement is password protected. Enter the password your bank set for it. It is only used in this browser to open the file.'}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            type="password"
            label="PDF password"
            value={pdfPassword}
            onChange={(e) => setPdfPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && pdfAsk && pdfPassword) {
                const f = pdfAsk.file;
                setPdfAsk(null);
                setPdfPassword('');
                void onImport(f, pdfPassword);
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setPdfAsk(null); setPdfPassword(''); }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!pdfPassword}
            onClick={() => {
              if (!pdfAsk) return;
              const f = pdfAsk.file;
              setPdfAsk(null);
              setPdfPassword('');
              void onImport(f, pdfPassword);
            }}
          >
            Open
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!itemForm} onClose={() => setItemForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{itemForm?._id ? 'Edit budget item' : 'Add budget item'}</DialogTitle>
        {itemForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Name" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />
              <TextField select label="Type" value={itemForm.type} onChange={(e) => setItemForm({ ...itemForm, type: e.target.value as BudgetItemType })}>
                {BUDGET_ITEM_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
              </TextField>
              <TextField label="Planned per month (R)" type="number" value={itemForm.amount} onChange={(e) => setItemForm({ ...itemForm, amount: e.target.value })} />
              <TextField
                label="Statement keywords"
                helperText="Comma-separated words from your bank statement, e.g. mweb, virgin active"
                value={itemForm.keywords}
                onChange={(e) => setItemForm({ ...itemForm, keywords: e.target.value })}
              />
              <TextField label="Notes" multiline minRows={2} value={itemForm.notes} onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setItemForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveItem} disabled={!itemForm?.name.trim()}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* Debt dialog */}
      <Dialog open={!!debtForm} onClose={() => setDebtForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{debtForm?._id ? 'Edit debt' : 'Add debt'}</DialogTitle>
        {debtForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Lender" value={debtForm.name} onChange={(e) => setDebtForm({ ...debtForm, name: e.target.value })} />
              <TextField label="Balance (R)" type="number" value={debtForm.balance} onChange={(e) => setDebtForm({ ...debtForm, balance: e.target.value })} />
              <TextField label="Interest rate (% a year)" type="number" value={debtForm.interestRate} onChange={(e) => setDebtForm({ ...debtForm, interestRate: e.target.value })} />
              <TextField label="Current monthly payment (R)" type="number" value={debtForm.monthlyPayment} onChange={(e) => setDebtForm({ ...debtForm, monthlyPayment: e.target.value })} />
              <TextField label="Paying from the lump sum (R)" type="number" value={debtForm.payFromPayout} onChange={(e) => setDebtForm({ ...debtForm, payFromPayout: e.target.value })} />
              <TextField label="Notes" multiline minRows={2} value={debtForm.notes} onChange={(e) => setDebtForm({ ...debtForm, notes: e.target.value })} />
              <FormControlLabel
                control={<Checkbox checked={debtForm.settled} onChange={(e) => setDebtForm({ ...debtForm, settled: e.target.checked })} />}
                label="Settled (paid-up letter received)"
              />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setDebtForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveDebt} disabled={!debtForm?.name.trim()}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
