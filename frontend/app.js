const state = {
  requests: [],
  quotes: [],
  orders: [],
  suppliers: [],
  supplierLogs: [],
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
});

const $ = (selector) => document.querySelector(selector);

document.addEventListener('DOMContentLoaded', () => {
  const requiredDate = new Date();
  requiredDate.setDate(requiredDate.getDate() + 21);
  $('#request-form').requiredDate.value = requiredDate.toISOString().slice(0, 10);

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 10);
  $('#quote-form').validUntil.value = validUntil.toISOString().slice(0, 10);

  document.querySelectorAll('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(button.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#refresh-btn').addEventListener('click', loadOverview);
  $('#request-form').addEventListener('submit', createRequest);
  $('#quote-form').addEventListener('submit', createQuote);
  $('#supplier-form').addEventListener('submit', createSupplier);
  loadOverview();
});

async function loadOverview() {
  const data = await api('/api/overview');
  applyState(data);
  toast('数据已刷新');
}

async function createRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    itemName: form.itemName.value.trim(),
    quantity: Number(form.quantity.value),
    unit: form.unit.value.trim(),
    budgetCents: toCents(form.budget.value),
    requiredDate: form.requiredDate.value,
    requester: form.requester.value.trim(),
    note: form.note.value.trim(),
  };
  const data = await api('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('询价单已创建');
}

async function createQuote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const requestId = form.requestId.value;
  if (!requestId) {
    toast('请先选择询价单');
    return;
  }
  const supplierName = form.supplierName.value;
  if (!supplierName) {
    toast('请先选择供应商');
    return;
  }
  const payload = {
    supplierName: supplierName,
    unitPriceCents: toCents(form.unitPrice.value),
    freightCents: toCents(form.freight.value),
    leadDays: Number(form.leadDays.value),
    paymentTerms: form.paymentTerms.value.trim(),
    validUntil: form.validUntil.value,
    remark: form.remark.value.trim(),
  };
  const data = await api(`/api/requests/${requestId}/quotes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('报价已保存');
}

async function createSupplier(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    name: form.name.value.trim(),
    contact: form.contact.value.trim(),
  };
  await api('/api/suppliers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  form.reset();
  loadOverview();
  toast('供应商已创建');
}

async function disableSupplier(supplierId, supplierName) {
  const reason = prompt(`请输入停用【${supplierName}】的原因：`);
  if (!reason || !reason.trim()) {
    toast('请输入停用原因');
    return;
  }
  const operator = prompt('请输入操作人：', '采购员') || '采购员';
  await api(`/api/suppliers/${supplierId}/disable`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason.trim(), operator: operator.trim() }),
  });
  loadOverview();
  toast('供应商已停用');
}

async function enableSupplier(supplierId, supplierName) {
  if (!confirm(`确认要恢复【${supplierName}】的供应商资格吗？恢复后该供应商将可再次被引用。`)) {
    return;
  }
  const reason = prompt(`请输入恢复【${supplierName}】的原因：`);
  if (!reason || !reason.trim()) {
    toast('请输入恢复原因');
    return;
  }
  const operator = prompt('请输入操作人：', '管理员') || '管理员';
  await api(`/api/suppliers/${supplierId}/enable`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason.trim(), operator: operator.trim() }),
  });
  loadOverview();
  toast('供应商已恢复启用');
}

async function createOrder(requestId, quoteId) {
  const data = await api(`/api/requests/${requestId}/orders`, {
    method: 'POST',
    body: JSON.stringify({ quoteId }),
  });
  applyState(data);
  toast('采购订单已生成');
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'request failed');
  }
  return data;
}

function applyState(data) {
  state.requests = data.requests || [];
  state.quotes = data.quotes || [];
  state.orders = data.orders || [];
  state.suppliers = data.suppliers || [];
  state.supplierLogs = data.supplierLogs || [];
  renderMetrics();
  renderSelects();
  renderRequests();
  renderSuppliers();
  renderLogs();
}

function renderMetrics() {
  const openRequests = state.requests.filter((item) => item.status === 'quoting').length;
  const quoteCount = state.quotes.length;
  const orderCount = state.orders.length;
  const totalSpend = state.orders.reduce((sum, order) => sum + order.totalCents, 0);
  $('#metrics').innerHTML = [
    metric('待比价询价单', openRequests),
    metric('已收报价', quoteCount),
    metric('已生成订单', orderCount),
    metric('订单金额', formatCents(totalSpend)),
  ].join('');
}

function metric(label, value) {
  return `<div class="metric"><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(value))}</strong></div>`;
}

function renderSelects() {
  const quoting = state.requests.filter((item) => item.status === 'quoting');
  $('#quote-request-select').innerHTML = quoting.length
    ? quoting.map((request) => `<option value="${request.id}">${escapeHTML(request.itemName)} · ${request.quantity}${escapeHTML(request.unit)}</option>`).join('')
    : '<option value="">暂无可报价询价单</option>';

  const activeSuppliers = state.suppliers.filter((s) => s.status === 'active');
  $('#quote-supplier-select').innerHTML = activeSuppliers.length
    ? `<option value="">请选择供应商</option>` + activeSuppliers.map((s) => `<option value="${escapeHTML(s.name)}">${escapeHTML(s.name)}</option>`).join('')
    : '<option value="">暂无可用供应商</option>';
}

function renderRequests() {
  if (!state.requests.length) {
    $('#request-list').innerHTML = '<div class="empty">暂无询价单。</div>';
    return;
  }
  $('#request-list').innerHTML = state.requests.map(renderRequestCard).join('');
  document.querySelectorAll('[data-order]').forEach((button) => {
    button.addEventListener('click', () => {
      createOrder(button.dataset.requestId, button.dataset.quoteId).catch((error) => toast(error.message));
    });
  });
}

function renderRequestCard(request) {
  const quotes = state.quotes.filter((quote) => quote.requestId === request.id);
  const order = state.orders.find((item) => item.requestId === request.id);
  const statusBadge = order
    ? `<span class="badge done">已下单 ${escapeHTML(order.orderNo)}</span>`
    : '<span class="badge warn">报价中</span>';
  return `
    <article class="request-card">
      <div class="request-head">
        <div>
          <h3>${escapeHTML(request.itemName)}</h3>
          <div class="request-meta">
            <span class="badge">${request.quantity}${escapeHTML(request.unit)}</span>
            <span class="badge">预算 ${formatCents(request.budgetCents)}</span>
            <span class="badge">需求 ${escapeHTML(request.requiredDate)}</span>
            <span class="badge">申请 ${escapeHTML(request.requester)}</span>
            ${statusBadge}
          </div>
        </div>
        <div>${quotes.length} 家报价</div>
      </div>
      ${quotes.length ? renderQuoteTable(request, quotes, order) : '<div class="empty">尚未录入供应商报价。</div>'}
    </article>
  `;
}

function renderQuoteTable(request, quotes, order) {
  return `
    <table class="quote-table">
      <thead>
        <tr>
          <th>供应商</th>
          <th>单价</th>
          <th>运费</th>
          <th>总价</th>
          <th>交期</th>
          <th>付款</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${quotes.map((quote) => `
          <tr class="${quote.isSupplierDisabled ? 'supplier-disabled' : ''}">
            <td>
              ${escapeHTML(quote.supplierName)}
              ${quote.isSupplierDisabled ? '<span class="badge danger">已停用</span>' : ''}
              ${quote.isRecommended ? '<span class="badge done">推荐</span>' : ''}
            </td>
            <td>${formatCents(quote.unitPriceCents)}</td>
            <td>${formatCents(quote.freightCents)}</td>
            <td><strong>${formatCents(quote.totalCents)}</strong></td>
            <td>${quote.leadDays} 天</td>
            <td>${escapeHTML(quote.paymentTerms)}</td>
            <td>
              <button class="order-button" data-order data-request-id="${request.id}" data-quote-id="${quote.id}" ${order || quote.isSupplierDisabled ? 'disabled' : ''}>
                ${order ? '已下单' : quote.isSupplierDisabled ? '供应商已停用' : '生成订单'}
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderSuppliers() {
  const list = $('#supplier-list');
  if (!state.suppliers.length) {
    list.innerHTML = '<div class="empty">暂无供应商档案。</div>';
    return;
  }
  list.innerHTML = `
    <table class="supplier-table">
      <thead>
        <tr>
          <th>供应商名称</th>
          <th>联系方式</th>
          <th>状态</th>
          <th>创建时间</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${state.suppliers.map((supplier) => `
          <tr class="${supplier.status === 'disabled' ? 'supplier-disabled' : ''}">
            <td><strong>${escapeHTML(supplier.name)}</strong></td>
            <td>${escapeHTML(supplier.contact || '-')}</td>
            <td>
              <span class="badge ${supplier.status === 'active' ? 'done' : 'danger'}">
                ${supplier.status === 'active' ? '正常' : '已停用'}
              </span>
            </td>
            <td>${formatDate(supplier.createdAt)}</td>
            <td>
              ${supplier.status === 'active'
                ? `<button class="danger-button" data-disable data-id="${supplier.id}" data-name="${escapeHTML(supplier.name)}">停用</button>`
                : `<button class="enable-button" data-enable data-id="${supplier.id}" data-name="${escapeHTML(supplier.name)}">恢复启用</button>`
              }
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  list.querySelectorAll('[data-disable]').forEach((btn) => {
    btn.addEventListener('click', () => disableSupplier(btn.dataset.id, btn.dataset.name).catch((e) => toast(e.message)));
  });
  list.querySelectorAll('[data-enable]').forEach((btn) => {
    btn.addEventListener('click', () => enableSupplier(btn.dataset.id, btn.dataset.name).catch((e) => toast(e.message)));
  });
}

function renderLogs() {
  const list = $('#logs-list');
  if (!state.supplierLogs.length) {
    list.innerHTML = '<div class="empty">暂无停用/启用记录。</div>';
    return;
  }
  list.innerHTML = `
    <table class="logs-table">
      <thead>
        <tr>
          <th>时间</th>
          <th>供应商</th>
          <th>操作</th>
          <th>原因</th>
          <th>操作人</th>
        </tr>
      </thead>
      <tbody>
        ${state.supplierLogs.map((log) => `
          <tr>
            <td>${formatDate(log.createdAt)}</td>
            <td><strong>${escapeHTML(log.supplierName)}</strong></td>
            <td>
              <span class="badge ${log.action === 'enable' ? 'done' : 'danger'}">
                ${log.action === 'enable' ? '恢复启用' : '停用'}
              </span>
            </td>
            <td>${escapeHTML(log.reason)}</td>
            <td>${escapeHTML(log.operator)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function formatDate(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCents(cents) {
  return money.format((Number(cents) || 0) / 100);
}

function toCents(value) {
  return Math.round(Number(value || 0) * 100);
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
