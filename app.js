const STORAGE_KEY = 'financas_pro_state';
const THEME_KEY = 'financas_pro_theme';
const paymentMethods = ['PIX', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro', 'Boleto', 'Transferência', 'Outro'];
const todayLocal = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const emptyState = () => ({ transactions: [], bills: [], vaults: [] });
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
let stateLoadWarning = false;

function normalizeState(saved) {
  const source = saved && typeof saved === 'object' ? saved : {};
  const transactions = Array.isArray(source.transactions) ? source.transactions : [];
  const bills = Array.isArray(source.bills) ? source.bills : [];
  const vaults = Array.isArray(source.vaults) ? source.vaults : [];

  return {
    transactions: transactions.filter(item => item && Number.isFinite(Number(item.amount))).map(item => ({
      id: String(item.id ?? createId()),
      type: item.type === 'entrada' ? 'entrada' : 'saida',
      desc: String(item.desc ?? ''),
      amount: Number(item.amount),
      date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayLocal(),
      category: String(item.category ?? 'Outros'),
      payment: String(item.payment ?? 'Outro')
    })),
    bills: bills.filter(item => item && Number.isFinite(Number(item.amount))).map(item => ({
      id: String(item.id ?? createId()),
      type: item.type === 'receivable' ? 'receivable' : 'payable',
      desc: String(item.desc ?? ''),
      amount: Number(item.amount),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : todayLocal(),
      category: String(item.category ?? 'Outros'),
      payment: String(item.payment ?? 'Outro'),
      paid: Boolean(item.paid)
    })),
    vaults: vaults.filter(item => item && typeof item === 'object').map(item => {
      const oldAmount = Number(item.amount) || 0;
      const movements = Array.isArray(item.movements)
        ? item.movements.filter(movement => movement && Number.isFinite(Number(movement.amount)) && Number(movement.amount) > 0).map(movement => ({
          id: String(movement.id ?? createId()),
          type: movement.type === 'withdraw' ? 'withdraw' : 'deposit',
          amount: Number(movement.amount),
          date: /^\d{4}-\d{2}-\d{2}$/.test(movement.date) ? movement.date : todayLocal(),
          desc: String(movement.desc ?? '')
        }))
        : oldAmount > 0 ? [{ id: createId(), type: 'deposit', amount: oldAmount, date: todayLocal(), desc: 'Saldo inicial migrado' }] : [];

      return {
        id: String(item.id ?? createId()),
        name: String(item.name ?? 'Reserva'),
        target: Number.isFinite(Number(item.target)) && Number(item.target) > 0 ? Number(item.target) : null,
        movements
      };
    })
  };
}

function loadState() {
  let savedState = null;
  try {
    savedState = localStorage.getItem(STORAGE_KEY);
    if (!savedState) return emptyState();
    const parsedState = JSON.parse(savedState);
    if (!parsedState || !['transactions', 'bills', 'vaults'].every(key => Array.isArray(parsedState[key]))) {
      throw new Error('Formato de dados inválido.');
    }
    return normalizeState(parsedState);
  } catch (error) {
    console.error('Não foi possível carregar os dados salvos.', error);
    stateLoadWarning = true;
    if (savedState) {
      try {
        localStorage.setItem(`${STORAGE_KEY}_recovery`, savedState);
      } catch (backupError) {
        console.error('Não foi possível guardar uma cópia dos dados inválidos.', backupError);
      }
    }
    return emptyState();
  }
}

let state = emptyState();
let selectedVaultId = null;
let selectedMonth = todayLocal().slice(0, 7);

function vaultBalance(vault) {
  return vault.movements.reduce((total, movement) => total + (movement.type === 'deposit' ? movement.amount : -movement.amount), 0);
}

function init() {
  state = loadState();
  document.getElementById('txDate').value = todayLocal();
  document.getElementById('billDueDate').value = todayLocal();
  document.getElementById('monthFilter').value = selectedMonth;
  document.getElementById('monthFilter').addEventListener('change', event => {
    selectedMonth = event.target.value || todayLocal().slice(0, 7);
    render();
  });
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  } catch (error) {
    console.warn('Não foi possível carregar a preferência de tema.', error);
  }
  document.documentElement.classList.toggle('dark', savedTheme === 'dark');
  updateThemeIcons();
  if (stateLoadWarning) {
    alert('Os dados salvos não puderam ser lidos. Uma cópia foi mantida para recuperação quando possível; a aplicação abriu vazia.');
  }

  render();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    alert('Não foi possível salvar neste navegador. Exporte seus dados ou libere espaço no armazenamento.');
  }
  render();
}

function formatMoney(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function switchTab(tabName) {
  document.querySelectorAll('.main-container > section').forEach(sec => sec.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));

  document.getElementById(`sec-${tabName}`).classList.remove('hidden');
  document.getElementById(`tab-${tabName}`).classList.add('active');
}

function render() {
  const totalIncomes = state.transactions
    .filter(t => t.type === 'entrada')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalExpenses = state.transactions
    .filter(t => t.type === 'saida')
    .reduce((acc, t) => acc + t.amount, 0);

  const monthlyTransactions = state.transactions.filter(t => t.date.slice(0, 7) === selectedMonth);
  const monthlyIncomes = monthlyTransactions
    .filter(t => t.type === 'entrada')
    .reduce((acc, t) => acc + t.amount, 0);
  const monthlyExpenses = monthlyTransactions
    .filter(t => t.type === 'saida')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalSaved = state.vaults.reduce((acc, v) => acc + vaultBalance(v), 0);
  const freeBalance = totalIncomes - totalExpenses - totalSaved;

  document.getElementById('kpiFreeBalance').innerText = formatMoney(freeBalance);
  document.getElementById('kpiIncomes').innerText = formatMoney(monthlyIncomes);
  document.getElementById('kpiExpenses').innerText = formatMoney(monthlyExpenses);
  document.getElementById('kpiSaved').innerText = formatMoney(totalSaved);

  renderAlerts();
  renderTransactions();
  renderBills();
  renderVaults();
}

function renderAlerts() {
  const today = todayLocal();
  const pendingBills = state.bills.filter(b => !b.paid);

  const badge = document.getElementById('badgePendingBills');
  if (pendingBills.length > 0) {
    badge.innerText = pendingBills.length;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  const todayTime = new Date(`${today}T00:00:00`).getTime();
  const overdueOrNear = pendingBills.filter(b => {
    const dueTime = new Date(`${b.dueDate}T00:00:00`).getTime();
    return (dueTime - todayTime) / 86400000 <= 7;
  });
  const alertSection = document.getElementById('alertSection');

  if (overdueOrNear.length > 0) {
    alertSection.classList.remove('hidden');
    document.getElementById('alertMessage').innerText =
      `Você possui ${overdueOrNear.length} conta(s) a pagar ou receber vencendo nos próximos dias ou já vencidas.`;
  } else {
    alertSection.classList.add('hidden');
  }
}

function renderTransactions() {
  const recentTbody = document.getElementById('recentTransactionsTable');
  const fullTbody = document.getElementById('fullTransactionsTable');

  const sorted = [...state.transactions].sort((a, b) => new Date(b.date) - new Date(a.date));

  const generateRecentRow = t => `
    <tr>
      <td class="tx-title">${escapeHTML(t.desc)}</td>
      <td class="tx-meta">${t.date.split('-').reverse().join('/')}</td>
      <td class="tx-meta">${escapeHTML(t.category)}</td>
      <td class="text-right tx-amount ${t.type === 'entrada' ? 'text-green' : 'text-red'}">${t.type === 'entrada' ? '+' : '-'} ${formatMoney(t.amount)}</td>
    </tr>
  `;
  const generateFullRow = t => `
    <tr>
      <td><span class="status-badge ${t.type === 'entrada' ? 'badge-entrada' : 'badge-saida'}">${t.type === 'entrada' ? 'Entrada' : 'Saída'}</span></td>
      <td class="tx-title">${escapeHTML(t.desc)}</td>
      <td class="tx-meta">${escapeHTML(t.category)}</td>
      <td class="tx-meta">${t.date.split('-').reverse().join('/')}</td>
      <td class="tx-meta">${escapeHTML(t.payment)}</td>
      <td class="text-right tx-amount ${t.type === 'entrada' ? 'text-green' : 'text-red'}">${t.type === 'entrada' ? '+' : '-'} ${formatMoney(t.amount)}</td>
      <td class="text-center">
        <button data-action="delete-transaction" data-id="${escapeHTML(t.id)}" type="button" class="icon-btn-delete" aria-label="Excluir lançamento">
          <svg class="icon-xs" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        </button>
      </td>
    </tr>
  `;

  recentTbody.innerHTML =
    sorted.slice(0, 5).map(generateRecentRow).join('') ||
    `<tr><td colspan="4" class="empty-cell">Nenhum lançamento.</td></tr>`;

  fullTbody.innerHTML =
    sorted.map(generateFullRow).join('') ||
    `<tr><td colspan="7" class="empty-cell">Nenhum lançamento cadastrado.</td></tr>`;
}

function handleAddTransaction(e) {
  e.preventDefault();
  const amount = Number(document.getElementById('txAmount').value);
  if (!Number.isFinite(amount) || amount <= 0) {
    alert('Informe um valor maior que zero.');
    return;
  }
  const newTx = {
    id: createId(),
    type: document.getElementById('txType').value,
    desc: document.getElementById('txDesc').value,
    amount,
    date: document.getElementById('txDate').value,
    category: document.getElementById('txCategory').value,
    payment: document.getElementById('txPayment').value
  };

  state.transactions.push(newTx);
  document.getElementById('txForm').reset();
  document.getElementById('txDate').value = todayLocal();
  saveState();
}

function deleteTransaction(id) {
  state.transactions = state.transactions.filter(t => String(t.id) !== String(id));
  saveState();
}

function renderBills() {
  const tbody = document.getElementById('billsTable');
  const today = todayLocal();

  tbody.innerHTML =
    state.bills
      .map(b => {
        let statusBadge = `<span class="status-badge badge-paid">${b.type === 'receivable' ? 'Recebido' : 'Pago'}</span>`;
        if (!b.paid) {
          if (b.dueDate < today) {
            statusBadge = `<span class="status-badge badge-overdue">Atrasado</span>`;
          } else if (b.dueDate === today) {
            statusBadge = `<span class="status-badge badge-today">Vence Hoje</span>`;
          } else {
            statusBadge = `<span class="status-badge badge-pending">Pendente</span>`;
          }
        }

        return `
          <tr class="${b.paid ? 'row-paid' : ''}">
            <td>${b.type === 'receivable' ? 'A receber' : 'A pagar'}</td>
            <td>${statusBadge}</td>
            <td class="tx-title">${escapeHTML(b.desc)}<div class="tx-meta">${escapeHTML(b.category)}</div></td>
            <td class="tx-meta">${b.dueDate.split('-').reverse().join('/')}</td>
            <td class="tx-meta">${escapeHTML(b.payment)}</td>
            <td class="tx-amount">${formatMoney(b.amount)}</td>
            <td class="text-center">
              ${
                !b.paid
                  ? `<button data-action="settle-bill" data-id="${escapeHTML(b.id)}" type="button" class="btn-pay">${b.type === 'receivable' ? 'Receber' : 'Pagar'}</button>`
                  : ''
              }
              <button data-action="delete-bill" data-id="${escapeHTML(b.id)}" type="button" class="icon-btn-delete" aria-label="Excluir conta">
                <svg class="icon-xs" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </button>
            </td>
          </tr>
        `;
      })
      .join('') || `<tr><td colspan="7" class="empty-cell">Nenhuma conta agendada.</td></tr>`;
}

function handleAddBill(e) {
  e.preventDefault();
  const amount = Number(document.getElementById('billAmount').value);
  if (!Number.isFinite(amount) || amount <= 0) {
    alert('Informe um valor maior que zero.');
    return;
  }
  const newBill = {
    id: createId(),
    type: document.getElementById('billType').value,
    desc: document.getElementById('billDesc').value,
    amount,
    dueDate: document.getElementById('billDueDate').value,
    category: document.getElementById('billCategory').value,
    payment: document.getElementById('billPayment').value,
    paid: false
  };

  state.bills.push(newBill);
  document.getElementById('billForm').reset();
  document.getElementById('billDueDate').value = todayLocal();
  saveState();
}

function payBill(id) {
  const bill = state.bills.find(b => String(b.id) === String(id));
  if (bill) {
    bill.paid = true;
    state.transactions.push({
      id: createId(),
      type: bill.type === 'receivable' ? 'entrada' : 'saida',
      desc: `${bill.type === 'receivable' ? 'Recebimento' : 'Pagamento'}: ${bill.desc}`,
      amount: bill.amount,
      date: todayLocal(),
      category: bill.category,
      payment: bill.payment
    });
    saveState();
  }
}

function deleteBill(id) {
  state.bills = state.bills.filter(b => String(b.id) !== String(id));
  saveState();
}

function renderVaults() {
  const grid = document.getElementById('vaultsGrid');
  const dashSummary = document.getElementById('dashVaultsSummary');

  grid.innerHTML =
    state.vaults
      .map(v => {
        const amount = vaultBalance(v);
        const percent = v.target ? Math.min(100, Math.round((amount / v.target) * 100)) : 0;
        return `
          <div class="card vault-card">
            <div>
              <div class="vault-top">
                <h4 class="vault-name">${escapeHTML(v.name)}</h4>
                <button data-action="delete-vault" data-id="${escapeHTML(v.id)}" type="button" class="icon-btn-delete" aria-label="Excluir caixinha">
                  <svg class="icon-xs" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
              </div>
              <div class="vault-amount">${formatMoney(amount)}</div>
              ${
                v.target
                  ? `
                <div class="progress-track">
                  <div class="progress-fill" style="width: ${percent}%"></div>
                </div>
                <div class="vault-goal-info">
                  <span>Meta: ${formatMoney(v.target)}</span>
                  <span>${percent}%</span>
                </div>
              `
                  : '<div class="vault-no-goal">Sem meta definida</div>'
              }
            </div>
            <button data-action="open-vault" data-id="${escapeHTML(v.id)}" type="button" class="btn-vault">
              Aporte / Resgate
            </button>
          </div>
        `;
      })
      .join('') || `<div class="vaults-empty">Nenhuma caixinha criada ainda.</div>`;

  dashSummary.innerHTML =
    state.vaults
      .slice(0, 3)
      .map(
        v => `
        <div class="vault-summary-item">
          <span class="tx-title">${escapeHTML(v.name)}</span>
          <span class="tx-amount text-blue">${formatMoney(vaultBalance(v))}</span>
        </div>
      `
      )
      .join('') || `<p class="tx-meta">Nenhuma reserva ativa.</p>`;

  const movementRows = state.vaults
    .flatMap(vault => vault.movements.map(movement => ({ ...movement, vaultName: vault.name })))
    .sort((a, b) => b.date.localeCompare(a.date));
  document.getElementById('vaultMovementsTable').innerHTML = movementRows
    .map(movement => `
      <tr>
        <td>${movement.type === 'deposit' ? 'Aporte' : 'Resgate'}</td>
        <td class="tx-title">${escapeHTML(movement.vaultName)}</td>
        <td class="tx-meta">${movement.date.split('-').reverse().join('/')}</td>
        <td class="tx-meta">${escapeHTML(movement.desc || 'Movimento')}</td>
        <td class="text-right tx-amount ${movement.type === 'deposit' ? 'text-green' : 'text-red'}">${movement.type === 'deposit' ? '+' : '-'} ${formatMoney(movement.amount)}</td>
      </tr>
    `)
    .join('') || '<tr><td colspan="5" class="empty-cell">Nenhum aporte ou resgate registrado.</td></tr>';
}

function handleAddVault(e) {
  e.preventDefault();
  const targetVal = document.getElementById('vaultTarget').value;
  const target = targetVal ? Number(targetVal) : null;
  if (target !== null && (!Number.isFinite(target) || target < 0)) {
    alert('A meta deve ser um valor igual ou maior que zero.');
    return;
  }
  const newVault = {
    id: createId(),
    name: document.getElementById('vaultName').value,
    target,
    movements: []
  };

  state.vaults.push(newVault);
  document.getElementById('vaultForm').reset();
  saveState();
}

function deleteVault(id) {
  state.vaults = state.vaults.filter(v => String(v.id) !== String(id));
  saveState();
}

function openVaultModal(id) {
  selectedVaultId = id;
  const vault = state.vaults.find(v => String(v.id) === String(id));
  if (!vault) return;
  document.getElementById('modalVaultTitle').textContent = vault.name;
  document.getElementById('vaultModal').classList.remove('hidden');
}

function closeVaultModal() {
  selectedVaultId = null;
  document.getElementById('vaultModal').classList.add('hidden');
  document.getElementById('modalOpAmount').value = '';
}

function executeVaultOperation() {
  const amount = Number(document.getElementById('modalOpAmount').value);
  const type = document.getElementById('modalOpType').value;

  if (!Number.isFinite(amount) || amount <= 0) {
    alert('Informe um valor maior que zero.');
    return;
  }

  const vault = state.vaults.find(v => String(v.id) === String(selectedVaultId));
  if (vault) {
    if (type === 'withdraw' && amount > vaultBalance(vault)) {
      alert('Saldo insuficiente na caixinha!');
      return;
    }
    vault.movements.push({
      id: createId(),
      type,
      amount,
      date: todayLocal(),
      desc: type === 'deposit' ? 'Aporte' : 'Resgate'
    });
    saveState();
    closeVaultModal();
  }
}

function updateThemeIcons() {
  const isDark = document.documentElement.classList.contains('dark');
  sunIcon.classList.toggle('hidden', !isDark);
  moonIcon.classList.toggle('hidden', isDark);
}

const themeToggle = document.getElementById('themeToggle');
const sunIcon = document.getElementById('sunIcon');
const moonIcon = document.getElementById('moonIcon');

themeToggle.addEventListener('click', () => {
  document.documentElement.classList.toggle('dark');
  const isDark = document.documentElement.classList.contains('dark');
  try {
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  } catch (error) {
    console.warn('Não foi possível salvar a preferência de tema.', error);
  }
  updateThemeIcons();
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const { action, id } = button.dataset;
  if (action === 'delete-transaction') deleteTransaction(id);
  else if (action === 'settle-bill') payBill(id);
  else if (action === 'delete-bill') deleteBill(id);
  else if (action === 'delete-vault') deleteVault(id);
  else if (action === 'open-vault') openVaultModal(id);
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}