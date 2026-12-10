/**
 * Expense Tracker — script.js
 * ------------------------------------------------------------
 * Plain (vanilla) JavaScript, no libraries.
 *
 * Sections:
 *   1. Constants & configuration
 *   2. LocalStorage helpers
 *   3. Small utility helpers
 *   4. Transaction store (the single source of truth)
 *   5. Calculations
 *   6. Rendering (DOM updates)
 *   7. Form validation
 *   8. Theme (light / dark)
 *   9. Event handlers & app start-up
 *
 * Everything lives inside an IIFE (Immediately Invoked Function
 * Expression). Variables declared in here are private to the app
 * and never become global variables.
 */
(() => {
  'use strict';

  /* ==========================================================
     1. Constants & configuration
     ========================================================== */

  const STORAGE_KEYS = Object.freeze({
    TRANSACTIONS: 'expense-tracker:transactions',
    THEME: 'expense-tracker:theme',
  });

  const TRANSACTION_TYPES = Object.freeze({
    INCOME: 'income',
    EXPENSE: 'expense',
  });

  const THEMES = Object.freeze({
    LIGHT: 'light',
    DARK: 'dark',
  });

  const LIMITS = Object.freeze({
    TITLE_MAX_LENGTH: 60,
    AMOUNT_MAX: 1000000000,
    // Digits, optionally followed by a dot and 1–2 decimals: "25", "25.5", "25.50"
    AMOUNT_PATTERN: /^\d+(\.\d{1,2})?$/,
  });

  // Built-in browser formatters for money and dates
  const currencyFormatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  });

  const dateFormatter = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  /* ==========================================================
     2. LocalStorage helpers
     ========================================================== */

  /**
   * Safely reads a string from LocalStorage.
   * (Some browsers block storage in private mode, which throws an error.)
   * @param {string} key
   * @returns {string|null}
   */
  const readStorage = (key) => {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.warn(`Could not read "${key}" from LocalStorage.`, error);
      return null;
    }
  };

  /**
   * Safely writes a string to LocalStorage.
   * @param {string} key
   * @param {string} value
   */
  const writeStorage = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn(`Could not save "${key}" to LocalStorage.`, error);
    }
  };

  /**
   * Checks that a value loaded from storage looks like a real transaction.
   * Protects the app from broken or manually edited data.
   * @param {*} item
   * @returns {boolean}
   */
  const isValidTransaction = (item) =>
    item !== null &&
    typeof item === 'object' &&
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    Number.isFinite(item.amount) &&
    item.amount > 0 &&
    Object.values(TRANSACTION_TYPES).includes(item.type);

  /**
   * Loads the saved transactions array (or an empty array).
   * @returns {Array<Object>}
   */
  const loadTransactions = () => {
    const raw = readStorage(STORAGE_KEYS.TRANSACTIONS);
    if (!raw) return [];

    try {
      const parsed = JSON.parse(raw); // text -> JavaScript array
      return Array.isArray(parsed) ? parsed.filter(isValidTransaction) : [];
    } catch (error) {
      console.warn('Saved transactions could not be read and were ignored.', error);
      return [];
    }
  };

  /**
   * Saves the transactions array as JSON text.
   * @param {Array<Object>} transactions
   */
  const saveTransactions = (transactions) => {
    writeStorage(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions)); // array -> text
  };

  /* ==========================================================
     3. Small utility helpers
     ========================================================== */

  /** Creates a reasonably unique id, e.g. "lq2x8k3a-4f9z1c7b". */
  const generateId = () =>
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  /** 1234.5 -> "$1,234.50" */
  const formatCurrency = (amount) => currencyFormatter.format(amount);

  /** ISO date string -> "Dec 10, 2026" */
  const formatDate = (isoString) => {
    const date = new Date(isoString);
    return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
  };

  const HTML_ESCAPES = Object.freeze({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  });

  /**
   * Makes user text safe to place inside HTML.
   * Without this, a title like "<img onerror=...>" could run code.
   * @param {*} value
   * @returns {string}
   */
  const escapeHTML = (value) =>
    String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

  /* ==========================================================
     4. Transaction store
     ----------------------------------------------------------
     The store keeps the list of transactions in a private
     variable. The rest of the app can only change it through
     add() and remove(), and every change is saved automatically.
     ========================================================== */

  /**
   * @param {Array<Object>} initialTransactions
   */
  const createTransactionStore = (initialTransactions = []) => {
    let transactions = [...initialTransactions];

    // Replace the list and persist it in one place
    const commit = (nextTransactions) => {
      transactions = nextTransactions;
      saveTransactions(transactions);
    };

    return {
      getAll: () => [...transactions], // return a copy so nobody mutates our data
      add: (transaction) => commit([transaction, ...transactions]), // newest first
      remove: (id) => commit(transactions.filter((item) => item.id !== id)),
    };
  };

  /**
   * Builds a new transaction object from validated form data.
   * @param {{title: string, amount: string, type: string}} data
   */
  const createTransaction = ({ title, amount, type }) => ({
    id: generateId(),
    title,
    amount: Math.round(Number(amount) * 100) / 100, // keep 2 decimals
    type,
    createdAt: new Date().toISOString(),
  });

  /* ==========================================================
     5. Calculations
     ========================================================== */

  /** Adds up the amounts of every transaction of one type. */
  const sumByType = (transactions, type) =>
    transactions
      .filter((item) => item.type === type)
      .reduce((total, item) => total + item.amount, 0);

  /**
   * @param {Array<Object>} transactions
   * @returns {{income: number, expense: number, balance: number}}
   */
  const calculateTotals = (transactions) => {
    const income = sumByType(transactions, TRANSACTION_TYPES.INCOME);
    const expense = sumByType(transactions, TRANSACTION_TYPES.EXPENSE);

    return { income, expense, balance: income - expense };
  };

  /* ==========================================================
     6. Rendering (DOM updates)
     ========================================================== */

  /**
   * Returns the HTML for one <li> in the history list.
   * @param {Object} transaction
   * @returns {string}
   */
  const createTransactionHTML = (transaction) => {
    const isIncome = transaction.type === TRANSACTION_TYPES.INCOME;
    const safeTitle = escapeHTML(transaction.title);
    const sign = isIncome ? '+' : '−';

    return `
      <li class="transaction transaction--${transaction.type}" data-id="${escapeHTML(transaction.id)}">
        <span class="transaction__icon" aria-hidden="true">${isIncome ? '↑' : '↓'}</span>
        <div class="transaction__details">
          <p class="transaction__title" title="${safeTitle}">${safeTitle}</p>
          <p class="transaction__meta">
            ${isIncome ? 'Income' : 'Expense'}
            · <time datetime="${escapeHTML(transaction.createdAt)}">${formatDate(transaction.createdAt)}</time>
          </p>
        </div>
        <span class="transaction__amount">${sign}${formatCurrency(transaction.amount)}</span>
        <button
          type="button"
          class="transaction__delete"
          data-action="delete"
          aria-label="Delete ${safeTitle}"
        >&times;</button>
      </li>
    `;
  };

  /** Writes the three totals into the summary cards. */
  const renderSummary = (elements, totals) => {
    elements.balance.textContent = formatCurrency(totals.balance);
    elements.income.textContent = formatCurrency(totals.income);
    elements.expense.textContent = formatCurrency(totals.expense);
  };

  /** Rebuilds the history list, the item counter and the empty message. */
  const renderTransactionList = (elements, transactions) => {
    const count = transactions.length;

    elements.list.innerHTML = transactions.map(createTransactionHTML).join('');
    elements.emptyState.hidden = count > 0;
    elements.count.textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
  };

  /** Re-draws everything that depends on the transactions list. */
  const render = (elements, transactions) => {
    renderSummary(elements, calculateTotals(transactions));
    renderTransactionList(elements, transactions);
  };

  /* ==========================================================
     7. Form validation
     ========================================================== */

  /** Each validator returns an error message, or '' when the value is fine. */
  const validateTitle = (title) => {
    if (!title) return 'Please enter a title for this transaction.';
    if (title.length > LIMITS.TITLE_MAX_LENGTH) {
      return `Title must be ${LIMITS.TITLE_MAX_LENGTH} characters or fewer.`;
    }
    return '';
  };

  const validateAmount = (amount) => {
    if (!amount) return 'Please enter an amount.';

    const value = Number(amount);
    if (Number.isFinite(value) && value <= 0) return 'Amount must be a positive number greater than 0.';
    if (!LIMITS.AMOUNT_PATTERN.test(amount)) {
      return 'Enter a valid amount, e.g. 25 or 25.50 (max. 2 decimals).';
    }
    if (value > LIMITS.AMOUNT_MAX) {
      return `Amount must not exceed ${formatCurrency(LIMITS.AMOUNT_MAX)}.`;
    }
    return '';
  };

  const validateType = (type) =>
    Object.values(TRANSACTION_TYPES).includes(type)
      ? ''
      : 'Please choose whether this is Income or an Expense.';

  // Field name -> validator. Adding a new field later only needs one line here.
  const VALIDATORS = Object.freeze({
    title: validateTitle,
    amount: validateAmount,
    type: validateType,
  });

  /**
   * Reads the current form values as trimmed strings.
   * @param {HTMLFormElement} form
   */
  const readFormData = (form) => {
    const formData = new FormData(form);

    return {
      title: String(formData.get('title') ?? '').trim(),
      amount: String(formData.get('amount') ?? '').trim(),
      type: String(formData.get('type') ?? ''),
    };
  };

  /**
   * Runs every validator and keeps only the fields that have errors.
   * @returns {Object} e.g. { amount: 'Please enter an amount.' }
   */
  const validateTransaction = (data) =>
    Object.fromEntries(
      Object.entries(VALIDATORS)
        .map(([field, validate]) => [field, validate(data[field])])
        .filter(([, message]) => message)
    );

  /**
   * Shows (or clears, when message is '') the error for one field.
   * @param {HTMLFormElement} form
   * @param {string} field
   * @param {string} message
   */
  const setFieldError = (form, field, message) => {
    const group = form.querySelector(`[data-field="${field}"]`);
    if (!group) return;

    const hasError = Boolean(message);
    group.classList.toggle('has-error', hasError);
    group.querySelector('.form__error').textContent = message;
    group
      .querySelectorAll('input')
      .forEach((input) => input.setAttribute('aria-invalid', String(hasError)));
  };

  /** Updates every field's error message at once. */
  const showFormErrors = (form, errors) => {
    Object.keys(VALIDATORS).forEach((field) => setFieldError(form, field, errors[field] ?? ''));
  };

  /** Moves keyboard focus to the first field that has a problem. */
  const focusFirstInvalidField = (form, errors) => {
    const firstInvalid = Object.keys(VALIDATORS).find((field) => errors[field]);
    form.querySelector(`[data-field="${firstInvalid}"] input`)?.focus();
  };

  /* ==========================================================
     8. Theme (light / dark)
     ========================================================== */

  /** Saved choice first, otherwise follow the operating-system setting. */
  const getInitialTheme = () => {
    const savedTheme = readStorage(STORAGE_KEYS.THEME);
    if (Object.values(THEMES).includes(savedTheme)) return savedTheme;

    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    return prefersDark ? THEMES.DARK : THEMES.LIGHT;
  };

  /**
   * Applies a theme to <html data-theme="..."> and updates the toggle button.
   * @param {string} theme
   * @param {HTMLButtonElement} toggleButton
   */
  const applyTheme = (theme, toggleButton) => {
    const isDark = theme === THEMES.DARK;

    document.documentElement.dataset.theme = theme;
    toggleButton.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} theme`);
    toggleButton.querySelector('.theme-toggle__icon').textContent = isDark ? '☀️' : '🌙';
    toggleButton.querySelector('.theme-toggle__text').textContent = isDark ? 'Light' : 'Dark';
  };

  /** Flips between light and dark and remembers the choice. */
  const toggleTheme = (toggleButton) => {
    const currentTheme = document.documentElement.dataset.theme;
    const nextTheme = currentTheme === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK;

    applyTheme(nextTheme, toggleButton);
    writeStorage(STORAGE_KEYS.THEME, nextTheme);
  };

  /* ==========================================================
     9. Event handlers & app start-up
     ========================================================== */

  /** Finds every element the app needs, once. */
  const getElements = () => ({
    form: document.querySelector('#transaction-form'),
    list: document.querySelector('#transaction-list'),
    emptyState: document.querySelector('#empty-state'),
    count: document.querySelector('#transaction-count'),
    balance: document.querySelector('#balance-total'),
    income: document.querySelector('#income-total'),
    expense: document.querySelector('#expense-total'),
    themeToggle: document.querySelector('#theme-toggle'),
  });

  /** Validate -> save -> re-render -> reset the form. */
  const handleFormSubmit = (event, store, refresh) => {
    event.preventDefault(); // stop the page from reloading

    const form = event.currentTarget;
    const data = readFormData(form);
    const errors = validateTransaction(data);

    showFormErrors(form, errors);

    if (Object.keys(errors).length > 0) {
      focusFirstInvalidField(form, errors);
      return; // invalid: do not save anything
    }

    store.add(createTransaction(data));
    refresh();

    form.reset();
    form.elements.title.focus();
  };

  /** Clears a field's error as soon as the user starts fixing it. */
  const handleFormInput = (event) => {
    const { name } = event.target;
    if (name in VALIDATORS) {
      setFieldError(event.currentTarget, name, '');
    }
  };

  /**
   * One listener on the <ul> handles every delete button
   * (this is called "event delegation").
   */
  const handleListClick = (event, store, refresh) => {
    const deleteButton = event.target.closest('[data-action="delete"]');
    if (!deleteButton) return;

    const item = deleteButton.closest('[data-id]');
    store.remove(item.dataset.id);
    refresh();
  };

  /** Starts the app. */
  const init = () => {
    const elements = getElements();
    const store = createTransactionStore(loadTransactions());
    const refresh = () => render(elements, store.getAll());

    // Theme
    applyTheme(getInitialTheme(), elements.themeToggle);
    elements.themeToggle.addEventListener('click', () => toggleTheme(elements.themeToggle));

    // Form
    elements.form.addEventListener('submit', (event) => handleFormSubmit(event, store, refresh));
    elements.form.addEventListener('input', handleFormInput);

    // Transaction list
    elements.list.addEventListener('click', (event) => handleListClick(event, store, refresh));

    // First paint with any saved data
    refresh();
  };

  document.addEventListener('DOMContentLoaded', init);
})();
