/**
 * مینی هوش مصنوعی ریاضی
 * حل‌کننده مسائل ریاضی با نمایش مراحل
 */
(function () {
  'use strict';

  // ------------------------------------
  // Elements
  // ------------------------------------
  const inputEl = document.getElementById('problemInput');
  const solveBtn = document.getElementById('solveBtn');
  const clearBtn = document.getElementById('clearBtn');
  const copyBtn = document.getElementById('copyBtn');
  const resultBody = document.getElementById('resultBody');
  const modeBadge = document.getElementById('modeBadge');
  const chipsContainer = document.getElementById('chips');
  const contextEl = document.getElementById('contextInput');
  const mathKeyboard = document.getElementById('mathKeyboard');
  const uploadZone = document.getElementById('uploadZone');
  const imageInput = document.getElementById('imageInput');
  const uploadPlaceholder = document.getElementById('uploadPlaceholder');
  const uploadPreview = document.getElementById('uploadPreview');
  const previewImg = document.getElementById('previewImg');
  const previewName = document.getElementById('previewName');
  const previewStatus = document.getElementById('previewStatus');
  const rescanBtn = document.getElementById('rescanBtn');
  const changeImgBtn = document.getElementById('changeImgBtn');
  const removeImgBtn = document.getElementById('removeImgBtn');
  const uploadProgress = document.getElementById('uploadProgress');
  const progressFill = document.getElementById('progressFill');
  const progressText = document.getElementById('progressText');
  const uploadNote = document.getElementById('uploadNote');

  let lastResultText = '';
  let activeContext = null;
  let currentImageFile = null;
  let previewObjectUrl = null;
  let ocrWorker = null;
  let ocrBusy = false;
  let solveTimer = null;

  // ------------------------------------
  // Utilities
  // ------------------------------------
  function setBadge(text, state) {
    modeBadge.textContent = text;
    modeBadge.className = 'badge' + (state ? ' ' + state : '');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeInput(raw) {
    if (!raw) return '';
    let s = String(raw).trim();

    // Persian/Arabic digits to English
    const digitMap = {
      '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
      '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
      '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
      '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
    };
    s = s.replace(/[۰-۹٠-٩]/g, function (ch) { return digitMap[ch] || ch; });

    // Normalize operators and symbols
    s = s
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/—/g, '-')
      .replace(/–/g, '-')
      .replace(/،/g, ',')
      .replace(/؛/g, ';')
      .replace(/؟/g, '?')
      .replace(/٪/g, '%')
      .replace(/\u200c/g, ' ') // ZWNJ
      .replace(/\s+/g, ' ')
      .trim();

    // Common Persian math words (order matters)
    // Note: JS \b only works with ASCII word chars, so avoid it for Persian.
    const replacements = [
      [/مشتق\s*بگیر/g, 'مشتق'],
      [/حاصل\s*مشتق/g, 'مشتق'],
      [/دیفرانسیل/g, 'مشتق'],
      [/انتگرال\s*بگیر/g, 'انتگرال'],
      [/حاصل\s*انتگرال/g, 'انتگرال'],
      [/ساده\s*سازی\s*کن/g, 'ساده کن'],
      [/ساده\s*کنید/g, 'ساده کن'],
      [/ساده\s*سازی/g, 'ساده کن'],
      [/مختصر\s*کن/g, 'ساده کن'],
      [/حل\s*کنید/g, 'حل کن'],
      [/حل\s*معادله/g, 'حل کن'],
      [/محاسبه\s*کن/g, 'محاسبه'],
      [/حاصل\s*عبارت/g, 'محاسبه'],
      [/جذر/g, 'sqrt'],
      [/رادیکال/g, 'sqrt'],
      [/فاکتوریل/g, 'fact'],
      [/قدر\s*مطلق/g, 'abs'],
      [/قدرمطلق/g, 'abs'],
      [/سینوس/g, 'sin'],
      [/کسینوس/g, 'cos'],
      [/تانژانت/g, 'tan'],
      [/لگاریتم/g, 'log'],
      [/پی/g, 'pi'],
      [/درجه/g, 'deg']
    ];

    replacements.forEach(function (pair) {
      s = s.replace(pair[0], pair[1]);
    });

    // Replace ":" as division in some contexts only when between numbers
    s = s.replace(/(\d)\s*:\s*(\d)/g, '$1/$2');

    // Convert prefix function syntax like "جذر 81" -> "sqrt(81)" after mapping
    // Handled by convertPrefixFunctions for English function names too.
    s = convertPrefixFunctions(s);

    // Convert |expr| to abs(expr), innermost first
    let prev;
    do {
      prev = s;
      s = s.replace(/\|([^|]*)\|/g, function (_match, inner) {
        return 'abs(' + inner.trim() + ')';
      });
    } while (s !== prev);

    return s.trim();
  }

  function convertPrefixFunctions(s) {
    // Convert "abs -20" / "sqrt 81" style prefix calls into parenthesized ones
    const funcs = 'abs|sqrt|sin|cos|tan|cot|sec|csc|log|ln|exp|fact|factorial';
    const re = new RegExp('(^|[\\s(,+\\-*/^])(' + funcs + ')\\s+(-?\\d+(?:\\.\\d+)?|\\([^()]*\\)|[a-zA-Z][a-zA-Z0-9_]*|\\|[^|]*\\|)', 'gi');
    let prev;
    do {
      prev = s;
      s = s.replace(re, function (_m, lead, fn, arg) {
        return lead + fn + '(' + arg + ')';
      });
    } while (s !== prev);
    return s;
  }

  function stripPrefix(input) {
    // remove common leading verbs/labels
    let s = input.trim();
    const patterns = [
      /^(لطفا|لطفاً)\s*/i,
      /^(مسئله|سوال|سؤال)\s*[:：]?\s*/i,
      /^(حل\s*کن|محاسبه|حساب\s*کن)\s*[:：]?\s*/i,
      /^(پاسخ|جواب)\s*[:：]?\s*/i
    ];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < patterns.length; i++) {
        const next = s.replace(patterns[i], '').trim();
        if (next !== s) {
          s = next;
          changed = true;
        }
      }
    }

    // Remove trailing Persian instruction words
    s = s.replace(/\s*(?:را\s+)?(?:حل\s+کنید|حل\s*کن|محاسبه\s+کنید|محاسبه\s*کن|مشتق\s*بگیرید|مشتق\s*بگیر|حساب\s+کنید|چیست|چقدر\s+است)[؟?]?\s*$/i, '').trim();
    s = s.replace(/[؟?]+\s*$/, '').trim();
    return s;
  }

  /**
   * توضیحات تکمیلی کاربر را تحلیل می‌کند تا حل‌کننده بهتر مسئله را بفهمد.
   * موارد قابل تشخیص: متغیر مورد نظر، دقت اعشار، جایگذاری مقادیر،
   * سبک توضیح (مختصر یا ساده‌تر) و هر توضیح آزاد دیگر برای نمایش در خروجی.
   */
  function parseContext(raw) {
    const ctx = {
      raw: String(raw || '').trim(),
      variable: null,
      precision: null,
      brief: false,
      detailed: false,
      substitutions: {},
      hints: []
    };
    if (!ctx.raw) return ctx;

    const s = normalizeInput(ctx.raw);

    // متغیر مورد نظر: «نسبت به t»، «برحسب x»
    const varMatch = s.match(/(?:نسبت\s+به|بر\s*حسب|متغیر)\s*([a-zA-Z])/i);
    if (varMatch) {
      ctx.variable = varMatch[1];
      ctx.hints.push('متغیر مورد نظر: ' + ctx.variable);
    }

    // تعداد رقم اعشار: «تا ۲ رقم اعشار»
    const precMatch = s.match(/(\d+)\s*(?:رقم\s*اعشار|اعشار)/);
    if (precMatch) {
      ctx.precision = Math.min(10, Math.max(0, parseInt(precMatch[1], 10)));
      ctx.hints.push('گرد کردن به ' + ctx.precision + ' رقم اعشار');
    }

    // جایگذاری مقادیر: «x = 3 و y = 4»
    const subRe = /([a-zA-Z])\s*=\s*(-?\d+(?:\.\d+)?)/g;
    let m;
    while ((m = subRe.exec(s)) !== null) {
      ctx.substitutions[m[1]] = parseFloat(m[2]);
    }
    const subKeys = Object.keys(ctx.substitutions);
    if (subKeys.length) {
      ctx.hints.push('جایگذاری: ' + subKeys.map(function (k) {
        return k + ' = ' + formatNumber(ctx.substitutions[k]);
      }).join(', '));
    }

    // سبک پاسخ
    ctx.brief = /(فقط\s*جواب|مختصر|کوتاه|خلاصه|بدون\s*مراحل)/.test(s);
    ctx.detailed = /(توضیح\s*کامل|مراحل\s*کامل|قدم\s*به\s*قدم|گام\s*به\s*گام|ساده\s*تر|دانش\s*آموز|دانشجو|کلاس\s*\d+|توضیح\s*بده|برای\s*فهم)/.test(s);
    if (ctx.brief) ctx.hints.push('نمایش فقط پاسخ نهایی');
    if (ctx.detailed) ctx.hints.push('توضیح ساده‌شده و کامل‌تر');

    return ctx;
  }

  function applyPrecision(text) {
    const ctx = activeContext;
    if (!ctx || ctx.precision == null) return text;
    const str = String(text);
    // فقط وقتی کل رشته یا مقدار اصلی عددی است، گرد می‌کنیم
    if (/^-?\d+(\.\d+)?$/.test(str.trim())) {
      const n = parseFloat(str);
      if (isFinite(n)) return formatNumber(Number(n.toFixed(ctx.precision)));
    }
    return str.replace(/(-?\d+\.\d+)/g, function (match) {
      return formatNumber(Number(parseFloat(match).toFixed(ctx.precision)));
    });
  }

  function substituteInExpression(expr, subs) {
    let out = String(expr);
    Object.keys(subs).forEach(function (k) {
      const re = new RegExp('\\b' + k + '\\b', 'g');
      out = out.replace(re, '(' + formatNumber(subs[k]) + ')');
    });
    return out;
  }

  function getPreferredVariable(expr) {
    const ctx = activeContext;
    if (ctx && ctx.variable && containsVariable(expr, ctx.variable)) {
      return ctx.variable;
    }
    return null;
  }

  function simpleExplanation(result) {
    switch (result.type) {
      case 'معادله خطی':
        return 'در معادله خطی، ابتدا جمله‌های دارای متغیر را یک سمت و اعداد ثابت را سمت دیگر می‌گذاریم، سپس دو طرف را بر ضریب متغیر تقسیم می‌کنیم.';
      case 'معادله درجه دوم':
        return 'برای معادله درجه دوم، آن را به شکل ax² + bx + c = 0 می‌نویسیم، دلتا (b² − 4ac) را حساب می‌کنیم و با فرمول ریشه‌ها جواب‌ها را پیدا می‌کنیم.';
      case 'مشتق':
        return 'مشتق‌گیری یعنی پیدا کردن نرخ تغییر تابع. هر جمله را با قاعده متناظرش (مثلاً قاعده توان: مشتق xⁿ برابر n·xⁿ⁻¹ است) مشتق می‌گیریم.';
      case 'انتگرال نامعین':
        return 'انتگرال نامعین، معکوس مشتق‌گیری است؛ یعنی تابعی را پیدا می‌کنیم که مشتقش برابر تابع داده‌شده باشد و در پایان ثابت C را اضافه می‌کنیم.';
      case 'ساده‌سازی':
        return 'در ساده‌سازی، عوامل مشترک صورت و مخرج را حذف می‌کنیم و جمله‌های هم‌جنس را جمع می‌بزنیم.';
      case 'محاسبه عددی':
        return 'طبق ترتیب عملیات، ابتدا پرانتزها و توان‌ها، سپس ضرب و تقسیم و در آخر جمع و تفریق انجام می‌شود.';
      default:
        return 'مسئله را به عبارت استاندارد ریاضی تبدیل کردیم و گام‌به‌گام به نتیجه رسیدیم.';
    }
  }

  function detectVariable(expr) {
    // find a likely variable (single letter) excluding common function names
    const reserved = {
      sin: 1, cos: 1, tan: 1, cot: 1, sec: 1, csc: 1,
      asin: 1, acos: 1, atan: 1,
      sinh: 1, cosh: 1, tanh: 1,
      log: 1, ln: 1, sqrt: 1, abs: 1, exp: 1,
      pi: 1, e: 1, i: 1,
      mod: 1, deg: 1, det: 1, inv: 1,
      derivative: 1, simplify: 1, solve: 1,
      fact: 1, factorial: 1
    };
    const matches = expr.match(/[a-zA-Z\u0600-\u06FF]+/g) || [];
    for (let i = 0; i < matches.length; i++) {
      const name = matches[i];
      const lower = name.toLowerCase();
      if (reserved[lower]) continue;
      if (lower === 'x' || lower === 'y' || lower === 'z' || lower === 'a' || lower === 'b' || lower === 'c' || lower === 'n' || lower === 't') {
        return name;
      }
    }
    // fallback: first non-reserved single letter
    for (let j = 0; j < matches.length; j++) {
      const name2 = matches[j];
      if (name2.length === 1 && !reserved[name2.toLowerCase()]) return name2;
    }
    return 'x';
  }

  function formatNumber(n) {
    if (typeof n !== 'number' || !isFinite(n)) return String(n);
    // Avoid floating point noise
    const rounded = Math.round(n * 1e12) / 1e12;
    if (Object.is(rounded, -0)) return '0';
    // Use plain notation when reasonable
    const abs = Math.abs(rounded);
    if (abs !== 0 && (abs >= 1e9 || abs < 1e-6)) {
      return rounded.toExponential();
    }
    // Trim unnecessary decimals
    let s = String(rounded);
    if (s.indexOf('e') === -1 && s.indexOf('.') !== -1) {
      s = s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
    }
    return s;
  }

  function nodeToString(node) {
    try {
      return node.toString({ parenthesis: 'keep', implicit: 'hide' });
    } catch (e) {
      return String(node);
    }
  }

  // ------------------------------------
  // Polynomial helpers (constant-first coefficients)
  // ------------------------------------
  function trimCoeffs(c) {
    while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-10) c.pop();
    return c;
  }

  function extractPolynomialCoeffs(node, variable) {
    if (!node) return null;
    if (node.isParenthesisNode) return extractPolynomialCoeffs(node.content, variable);

    if (node.isConstantNode || (node.isSymbolNode && node.name !== variable)) {
      try {
        const val = safeEvaluate(node.toString(), {});
        const num = typeof val === 'number' ? val : parseFloat(valueToString(val));
        if (!isFinite(num)) return null;
        return [num];
      } catch (e) {
        return null;
      }
    }
    if (node.isSymbolNode && node.name === variable) return [0, 1];

    if (node.isOperatorNode) {
      if (node.args.length === 1 && (node.op === '-' || node.op === '+')) {
        const a = extractPolynomialCoeffs(node.args[0], variable);
        return a ? (node.op === '-' ? a.map(function (v) { return -v; }) : a) : null;
      }
      if (node.args.length === 2 && (node.op === '+' || node.op === '-')) {
        const a = extractPolynomialCoeffs(node.args[0], variable);
        let b = extractPolynomialCoeffs(node.args[1], variable);
        if (!a || !b) return null;
        if (node.op === '-') b = b.map(function (v) { return -v; });
        const len = Math.max(a.length, b.length);
        const res = new Array(len).fill(0);
        for (let i = 0; i < len; i++) res[i] = (a[i] || 0) + (b[i] || 0);
        return trimCoeffs(res);
      }
      if (node.args.length === 2 && node.op === '*') {
        const a = extractPolynomialCoeffs(node.args[0], variable);
        const b = extractPolynomialCoeffs(node.args[1], variable);
        if (!a || !b) return null;
        const res = new Array(a.length + b.length - 1).fill(0);
        for (let i = 0; i < a.length; i++) {
          for (let j = 0; j < b.length; j++) res[i + j] += a[i] * b[j];
        }
        return trimCoeffs(res);
      }
      if (node.args.length === 2 && (node.op === '^' || node.op === '**')) {
        const base = extractPolynomialCoeffs(node.args[0], variable);
        let expVal;
        try {
          expVal = safeEvaluate(nodeToString(node.args[1]), {});
        } catch (e) {
          return null;
        }
        const n = typeof expVal === 'number' ? expVal : parseFloat(valueToString(expVal));
        if (!base || !isFinite(n) || n < 0 || Math.abs(n - Math.round(n)) > 1e-9 || n > 20) return null;
        let res = [1];
        for (let k = 0; k < Math.round(n); k++) {
          const next = new Array(res.length + base.length - 1).fill(0);
          for (let i = 0; i < res.length; i++) {
            for (let j = 0; j < base.length; j++) next[i + j] += res[i] * base[j];
          }
          res = next;
        }
        return trimCoeffs(res);
      }
      if (node.args.length === 2 && node.op === '/') {
        const num = extractPolynomialCoeffs(node.args[0], variable);
        let denVal;
        try {
          denVal = safeEvaluate(nodeToString(node.args[1]), {});
        } catch (e) {
          return null;
        }
        const den = typeof denVal === 'number' ? denVal : parseFloat(valueToString(denVal));
        if (!num || !isFinite(den) || Math.abs(den) < 1e-12) return null;
        return trimCoeffs(num.map(function (v) { return v / den; }));
      }
    }
    return null;
  }

  function coeffsToExpression(coeffs, variable) {
    const terms = [];
    for (let i = coeffs.length - 1; i >= 0; i--) {
      const val = coeffs[i];
      if (Math.abs(val) < 1e-10) continue;
      const c = formatNumber(val);
      if (i === 0) {
        terms.push(c);
      } else if (i === 1) {
        terms.push(Math.abs(val - 1) < 1e-10 ? variable : c + ' * ' + variable);
      } else {
        const pow = variable + '^' + i;
        terms.push(Math.abs(val - 1) < 1e-10 ? pow : c + ' * ' + pow);
      }
    }
    if (!terms.length) return '0';
    let out = terms[0];
    for (let i = 1; i < terms.length; i++) {
      const t = terms[i];
      if (t.charAt(0) === '-') out += ' - ' + t.slice(1);
      else out += ' + ' + t;
    }
    return out;
  }

  function polynomialDivide(num, den) {
    let r = num.slice();
    trimCoeffs(r);
    const d = den.slice();
    trimCoeffs(d);
    const dLead = d[d.length - 1];
    if (Math.abs(dLead) < 1e-12) return null;
    const q = new Array(Math.max(1, r.length - d.length + 1)).fill(0);
    let guard = 0;
    while (r.length >= d.length && !(r.length === 1 && Math.abs(r[0]) < 1e-10) && guard++ < 50) {
      const shift = r.length - d.length;
      const factor = r[r.length - 1] / dLead;
      q[shift] += factor;
      for (let i = 0; i < d.length; i++) r[shift + i] -= factor * d[i];
      trimCoeffs(r);
    }
    return { quotient: trimCoeffs(q), remainder: trimCoeffs(r) };
  }

  function safeSimplify(expr) {
    try {
      return math.simplify(expr);
    } catch (e) {
      return math.parse(expr);
    }
  }

  function safeEvaluate(expr, scope) {
    return math.evaluate(expr, scope || {});
  }

  function isNumericResult(value) {
    return typeof value === 'number' || (math.isBigNumber && math.isBigNumber(value)) || (math.isFraction && math.isFraction(value));
  }

  function valueToString(value) {
    try {
      if (typeof value === 'number') return formatNumber(value);
      if (math.isBigNumber && math.isBigNumber(value)) return value.toString();
      if (math.isFraction && math.isFraction(value)) return value.toString();
      if (math.isComplex && math.isComplex(value)) return value.toString();
      if (math.isMatrix && math.isMatrix(value)) return value.toString();
      if (Array.isArray(value)) return JSON.stringify(value);
      if (value && typeof value.toString === 'function') return value.toString();
      return String(value);
    } catch (e) {
      return String(value);
    }
  }

  function containsVariable(expr, variable) {
    try {
      const node = math.parse(expr);
      let found = false;
      node.traverse(function (n) {
        if (n && n.isSymbolNode && n.name === variable) {
          found = true;
        }
      });
      return found;
    } catch (e) {
      const re = new RegExp('\\b' + variable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
      return re.test(expr);
    }
  }

  // ------------------------------------
  // Solvers
  // ------------------------------------
  function solveLinear(leftExpr, rightExpr, variable) {
    // Solve a*x + b = 0 form by moving everything to left
    const leftNode = math.parse(leftExpr);
    const rightNode = math.parse(rightExpr);
    const diff = new math.OperatorNode('-', 'subtract', [leftNode, rightNode]);
    const simplified = math.simplify(diff);

    // f(x) = a*x + b
    const d = math.derivative(simplified, variable);
    const aNode = math.simplify(d);
    const bNode = math.simplify(simplified);

    const aVal = safeEvaluate(aNode.toString(), { [variable]: 0 });
    const bVal = safeEvaluate(bNode.toString(), { [variable]: 0 });
    const aNum = typeof aVal === 'number' ? aVal : parseFloat(valueToString(aVal));
    const bNum = typeof bVal === 'number' ? bVal : parseFloat(valueToString(bVal));

    if (!isFinite(aNum) || Math.abs(aNum) < 1e-12) {
      if (!isFinite(bNum) || Math.abs(bNum) < 1e-12) {
        return {
          type: 'معادله خطی',
          answer: 'بی‌نهایت جواب (همه مقادیر ' + variable + ')',
          steps: [
            { text: 'معادله را به فرم استاندارد منتقل می‌کنیم:', math: nodeToString(simplified) + ' = 0' },
            { text: 'ضریب ' + variable + ' صفر شد و عبارت ثابت هم صفر است.', math: '0 = 0' },
            { text: 'بنابراین معادله برای همه مقادیر برقرار است.', math: '' }
          ]
        };
      }
      return {
        type: 'معادله خطی',
        answer: 'بدون جواب',
        steps: [
          { text: 'معادله را به فرم استاندارد منتقل می‌کنیم:', math: nodeToString(simplified) + ' = 0' },
          { text: 'ضریب ' + variable + ' صفر شد اما عبارت ثابت صفر نیست.', math: formatNumber(bNum) + ' = 0' },
          { text: 'بنابراین معادله جواب ندارد.', math: '' }
        ]
      };
    }

    const xVal = -bNum / aNum;
    const xStr = applyPrecision(formatNumber(xVal));

    const steps = [];
    steps.push({ text: 'معادله اولیه:', math: leftExpr + ' = ' + rightExpr });
    steps.push({ text: 'همه جمله‌ها را به یک سمت منتقل می‌کنیم:', math: nodeToString(simplified) + ' = 0' });
    steps.push({ text: 'ضریب ' + variable + ' و عدد ثابت را مشخص می‌کنیم:', math: formatNumber(aNum) + ' * ' + variable + ' + (' + formatNumber(bNum) + ') = 0' });

    if (Math.abs(bNum) > 1e-12) {
      const moved = -bNum;
      steps.push({ text: 'عدد ثابت را به سمت دیگر می‌بریم:', math: formatNumber(aNum) + ' * ' + variable + ' = ' + formatNumber(moved) });
    } else {
      steps.push({ text: 'عدد ثابت صفر است:', math: formatNumber(aNum) + ' * ' + variable + ' = 0' });
    }

    steps.push({ text: 'دو طرف را بر ضریب ' + variable + ' تقسیم می‌کنیم:', math: variable + ' = ' + formatNumber(-bNum) + ' / ' + formatNumber(aNum) });
    steps.push({ text: 'مقدار نهایی ' + variable + ' به دست می‌آید:', math: variable + ' = ' + xStr });

    // Verification
    try {
      const checkLeft = safeEvaluate(leftExpr, { [variable]: xVal });
      const checkRight = safeEvaluate(rightExpr, { [variable]: xVal });
      steps.push({
        text: 'بررسی جواب (جایگذاری در معادله):',
        math: valueToString(checkLeft) + ' = ' + valueToString(checkRight)
      });
    } catch (e) {
      // ignore verification errors
    }

    return {
      type: 'معادله خطی',
      answer: variable + ' = ' + xStr,
      steps: steps
    };
  }

  function solveQuadratic(leftExpr, rightExpr, variable) {
    const leftNode = math.parse(leftExpr);
    const rightNode = math.parse(rightExpr);
    const diff = new math.OperatorNode('-', 'subtract', [leftNode, rightNode]);
    const simplified = math.simplify(diff);
    const polyStr = nodeToString(simplified);

    // Extract coefficients using derivatives: f(x)=a x^2 + b x + c
    const f0 = safeEvaluate(polyStr, { [variable]: 0 });
    const f1 = safeEvaluate(polyStr, { [variable]: 1 });
    const fm1 = safeEvaluate(polyStr, { [variable]: -1 });

    const c = typeof f0 === 'number' ? f0 : parseFloat(valueToString(f0));
    const f1n = typeof f1 === 'number' ? f1 : parseFloat(valueToString(f1));
    const fm1n = typeof fm1 === 'number' ? fm1 : parseFloat(valueToString(fm1));

    const a = (f1n + fm1n - 2 * c) / 2;
    const b = (f1n - fm1n) / 2;

    if (!isFinite(a) || Math.abs(a) < 1e-12) {
      // Not actually quadratic
      return solveLinear(leftExpr, rightExpr, variable);
    }

    const steps = [];
    steps.push({ text: 'معادله اولیه:', math: leftExpr + ' = ' + rightExpr });
    steps.push({ text: 'فرم استاندارد معادله درجه دوم:', math: polyStr + ' = 0' });
    steps.push({ text: 'ضرایب را مشخص می‌کنیم:', math: 'a = ' + formatNumber(a) + ', b = ' + formatNumber(b) + ', c = ' + formatNumber(c) });

    const delta = b * b - 4 * a * c;
    steps.push({ text: 'دلتا (Δ) را حساب می‌کنیم:', math: 'Δ = b^2 - 4ac = ' + formatNumber(b * b) + ' - 4*(' + formatNumber(a) + ')*(' + formatNumber(c) + ') = ' + formatNumber(delta) });

    let answer = '';
    if (delta > 1e-12) {
      const sqrtDelta = Math.sqrt(delta);
      const x1 = (-b + sqrtDelta) / (2 * a);
      const x2 = (-b - sqrtDelta) / (2 * a);
      steps.push({ text: 'چون Δ بزرگ‌تر از صفر است، دو جواب حقیقی داریم:', math: 'sqrt(Δ) = ' + formatNumber(sqrtDelta) });
      steps.push({ text: 'جواب اول:', math: variable + '1 = (-b + sqrt(Δ)) / (2a) = ' + applyPrecision(formatNumber(x1)) });
      steps.push({ text: 'جواب دوم:', math: variable + '2 = (-b - sqrt(Δ)) / (2a) = ' + applyPrecision(formatNumber(x2)) });
      answer = variable + '1 = ' + applyPrecision(formatNumber(x1)) + ' ، ' + variable + '2 = ' + applyPrecision(formatNumber(x2));
    } else if (Math.abs(delta) <= 1e-12) {
      const x = (-b) / (2 * a);
      steps.push({ text: 'چون Δ برابر صفر است، یک جواب مضاعف داریم:', math: variable + ' = -b / (2a) = ' + applyPrecision(formatNumber(x)) });
      answer = variable + ' = ' + applyPrecision(formatNumber(x)) + ' (ریشه مضاعف)';
    } else {
      const sqrtAbs = Math.sqrt(Math.abs(delta));
      const realPart = (-b) / (2 * a);
      const imagPart = sqrtAbs / (2 * a);
      steps.push({ text: 'چون Δ منفی است، جواب‌ها مختلط هستند:', math: 'sqrt(|Δ|) = ' + formatNumber(sqrtAbs) });
      steps.push({
        text: 'جواب‌ها:',
        math: variable + ' = ' + formatNumber(realPart) + ' ± ' + formatNumber(imagPart) + 'i'
      });
      answer = variable + ' = ' + formatNumber(realPart) + ' ± ' + formatNumber(imagPart) + 'i';
    }

    return {
      type: 'معادله درجه دوم',
      answer: answer,
      steps: steps
    };
  }

  function solveEquation(input) {
    const parts = input.split('=');
    if (parts.length !== 2) {
      return {
        type: 'خطا',
        error: true,
        message: 'فرمت معادله نامعتبر است. لطفاً یک علامت «=» استفاده کنید.',
        tips: ['نمونه: 2*x + 5 = 17', 'نمونه: x^2 - 5*x + 6 = 0']
      };
    }
    let leftExpr = parts[0].trim();
    let rightExpr = parts[1].trim();
    if (!leftExpr || !rightExpr) {
      return {
        type: 'خطا',
        error: true,
        message: 'هر دو طرف معادله باید مقدار داشته باشند.',
        tips: ['نمونه: 3*x - 9 = 0']
      };
    }

    const variable = getPreferredVariable(leftExpr + ' ' + rightExpr) || detectVariable(leftExpr + ' ' + rightExpr);

    // جایگذاری مقادیر سایر متغیرها از توضیحات تکمیلی (مثلاً y = 3 در معادله x + y = 10)
    const subs = (activeContext && activeContext.substitutions) || {};
    Object.keys(subs).forEach(function (k) {
      if (k === variable) return;
      const re = new RegExp('\\b' + k + '\\b');
      if (re.test(leftExpr + ' ' + rightExpr)) {
        const one = {};
        one[k] = subs[k];
        leftExpr = substituteInExpression(leftExpr, one);
        rightExpr = substituteInExpression(rightExpr, one);
      }
    });

    // Determine degree
    let degree = 0;
    try {
      const diffNode = math.simplify(new math.OperatorNode('-', 'subtract', [math.parse(leftExpr), math.parse(rightExpr)]));
      const d1 = math.simplify(math.derivative(diffNode, variable));
      const d2 = math.simplify(math.derivative(d1, variable));
      const d3 = math.simplify(math.derivative(d2, variable));

      const d3Val = Math.abs(Number(safeEvaluate(nodeToString(d3), { [variable]: 1.234 })));
      const d2Val = Math.abs(Number(safeEvaluate(nodeToString(d2), { [variable]: 2.345 })));
      const d1Val = Math.abs(Number(safeEvaluate(nodeToString(d1), { [variable]: 3.456 })));

      if (isFinite(d3Val) && d3Val > 1e-8) {
        degree = 3; // higher than quadratic
      } else if (isFinite(d2Val) && d2Val > 1e-8) {
        degree = 2;
      } else if (isFinite(d1Val) && d1Val > 1e-8) {
        degree = 1;
      } else {
        degree = 0;
      }
    } catch (e) {
      // fallback: try quadratic then linear
      degree = /(\^2|\*\*\s*2)/.test(input) ? 2 : 1;
    }

    try {
      if (degree === 0) {
        // No variable effect
        const leftVal = safeEvaluate(leftExpr, {});
        const rightVal = safeEvaluate(rightExpr, {});
        const ok = String(valueToString(leftVal)) === String(valueToString(rightVal));
        return {
          type: 'بررسی تساوی',
          answer: ok ? 'تساوی برقرار است' : 'تساوی برقرار نیست',
          steps: [
            { text: 'سمت چپ را محاسبه می‌کنیم:', math: valueToString(leftVal) },
            { text: 'سمت راست را محاسبه می‌کنیم:', math: valueToString(rightVal) },
            { text: ok ? 'دو طرف برابر هستند.' : 'دو طرف برابر نیستند.', math: '' }
          ]
        };
      }
      if (degree === 1) {
        return solveLinear(leftExpr, rightExpr, variable);
      }
      if (degree === 2) {
        return solveQuadratic(leftExpr, rightExpr, variable);
      }

      // degree >= 3: try numeric solve via math.solve or fallback
      if (typeof math.solve === 'function') {
        try {
          const solutions = math.solve(math.parse(leftExpr + ' - (' + rightExpr + ')'), variable);
          return {
            type: 'حل معادله',
            answer: variable + ' = ' + valueToString(solutions),
            steps: [
              { text: 'معادله اولیه:', math: leftExpr + ' = ' + rightExpr },
              { text: 'معادله را به فرم استاندارد بردیم و حل کردیم.', math: valueToString(solutions) }
            ],
            note: 'این معادله درجه بالاتر است و جواب به‌صورت کلی/نمادین محاسبه شد.'
          };
        } catch (e) {
          // fallthrough
        }
      }

      return {
        type: 'معادله',
        error: true,
        message: 'این نسخه به‌صورت کامل از معادلات درجه ۳ به بالا پشتیبانی نمی‌کند.',
        tips: [
          'معادلات خطی و درجه دوم را می‌توانید دقیق حل کنید.',
          'برای درجه بالاتر، اگر ممکن است معادله را ساده‌تر کنید یا تجزیه کنید.'
        ]
      };
    } catch (err) {
      return {
        type: 'خطا',
        error: true,
        message: 'در حل معادله مشکلی پیش آمد: ' + friendlyError(err),
        tips: ['عبارت را با نمادگذاری استاندارد بنویسید، مثلا: 2*x + 5 = 17']
      };
    }
  }

  function solveDerivative(input) {
    // Extract expression after keyword
    let expr = input
      .replace(/^مشتق\s*[:：]?\s*/i, '')
      .replace(/^derivative\s*[:：]?\s*/i, '')
      .trim();

    // Handle forms like "مشتق x^2 نسبت به x" or "d/dx x^2"
    const relativeMatch = expr.match(/^(.*?)(?:\s+نسبت\s+به\s+([a-zA-Z]))\s*$/i);
    let variable = null;
    if (relativeMatch) {
      expr = relativeMatch[1].trim();
      variable = relativeMatch[2].trim();
    }
    const ddx = expr.match(/^d\s*\/\s*d([a-zA-Z])\s*(.*)$/i);
    if (ddx) {
      variable = ddx[1];
      expr = ddx[2].trim();
    }

    if (!expr) {
      return { error: true, type: 'خطا', message: 'عبارت مشتق مشخص نیست.', tips: ['نمونه: مشتق x^3 + 2*x'] };
    }

    variable = variable || getPreferredVariable(expr) || detectVariable(expr);

    try {
      const node = math.parse(expr);
      const simplifiedInput = math.simplify(node);
      const derivative = math.derivative(node, variable);
      const simplifiedDeriv = math.simplify(derivative);

      const steps = [];
      steps.push({ text: 'تابع اولیه:', math: 'f(' + variable + ') = ' + nodeToString(simplifiedInput) });
      steps.push({ text: 'مشتق‌گیری نسبت به ' + variable + ' انجام می‌شود.', math: "d/d" + variable + " f(" + variable + ")" });
      steps.push({ text: 'حاصل مشتق:', math: nodeToString(derivative) });
      if (nodeToString(derivative) !== nodeToString(simplifiedDeriv)) {
        steps.push({ text: 'صورت ساده‌شده مشتق:', math: nodeToString(simplifiedDeriv) });
      }

      return {
        type: 'مشتق',
        answer: "f'(" + variable + ") = " + nodeToString(simplifiedDeriv),
        steps: steps
      };
    } catch (err) {
      return { error: true, type: 'خطا', message: 'در محاسبه مشتق مشکلی پیش آمد: ' + friendlyError(err), tips: ['نمونه: مشتق x^3 + 4*x^2 - 7*x + 2'] };
    }
  }

  function integrateNode(node, variable) {
    // Try symbolic integration via math.js if present
    if (typeof math.integral === 'function') {
      return math.integral(node, variable);
    }

    // Fallback: basic rule-based integrator for common expressions
    node = math.simplify(node);

    // Constant or expression without variable
    if (!containsVariable(nodeToString(node), variable)) {
      return new math.OperatorNode('*', 'multiply', [node, math.parse(variable)]);
    }

    // Symbol itself
    if (node.isSymbolNode && node.name === variable) {
      // x -> x^2/2
      return new math.OperatorNode('/', 'divide', [
        new math.OperatorNode('^', 'pow', [math.parse(variable), math.parse('2')]),
        math.parse('2')
      ]);
    }

    // Sum / difference
    if (node.isOperatorNode && (node.op === '+' || node.op === '-')) {
      const args = node.args.map(function (a) { return integrateNode(a, variable); });
      if (node.op === '+') {
        return args.reduce(function (acc, cur) {
          return new math.OperatorNode('+', 'add', [acc, cur]);
        });
      }
      // subtraction: a - b - c ...
      return args.slice(1).reduce(function (acc, cur) {
        return new math.OperatorNode('-', 'subtract', [acc, cur]);
      }, args[0]);
    }

    // Unary minus
    if (node.isOperatorNode && node.op === '-' && node.args.length === 1) {
      return new math.OperatorNode('-', 'unaryMinus', [integrateNode(node.args[0], variable)]);
    }

    // Constant multiple: c * f(x) or f(x) * c
    if (node.isOperatorNode && node.op === '*') {
      const left = node.args[0];
      const right = node.args[1];
      const leftHas = containsVariable(nodeToString(left), variable);
      const rightHas = containsVariable(nodeToString(right), variable);
      if (!leftHas && rightHas) {
        return new math.OperatorNode('*', 'multiply', [left, integrateNode(right, variable)]);
      }
      if (leftHas && !rightHas) {
        return new math.OperatorNode('*', 'multiply', [right, integrateNode(left, variable)]);
      }
      // try to treat as product with constant factors if more complex
      // fall through
    }

    // Division
    if (node.isOperatorNode && node.op === '/') {
      const num = node.args[0];
      const den = node.args[1];
      if (!containsVariable(nodeToString(den), variable) && containsVariable(nodeToString(num), variable)) {
        return new math.OperatorNode('/', 'divide', [integrateNode(num, variable), den]);
      }
      // c / x -> c * ln(abs(x))
      if (!containsVariable(nodeToString(num), variable) &&
          den.isSymbolNode && den.name === variable) {
        return new math.OperatorNode('*', 'multiply', [
          num,
          new math.FunctionNode('log', [new math.FunctionNode('abs', [den])])
        ]);
      }
      // c / x^n
      if (!containsVariable(nodeToString(num), variable) &&
          den.isOperatorNode && den.op === '^' &&
          den.args[0].isSymbolNode && den.args[0].name === variable) {
        const nVal = safeEvaluate(nodeToString(den.args[1]), {});
        if (typeof nVal === 'number' && Math.abs(nVal - 1) < 1e-12) {
          return new math.OperatorNode('*', 'multiply', [
            num,
            new math.FunctionNode('log', [new math.FunctionNode('abs', [den.args[0]])])
          ]);
        }
        if (typeof nVal === 'number' && Math.abs(nVal - 2) < 1e-12) {
          // integral of c/x^2 = -c/x
          return new math.OperatorNode('/', 'divide', [
            new math.OperatorNode('-', 'unaryMinus', [num]),
            den.args[0]
          ]);
        }
      }
    }

    // Power: x^n
    if (node.isOperatorNode && node.op === '^') {
      const base = node.args[0];
      const exp = node.args[1];
      if (base.isSymbolNode && base.name === variable && !containsVariable(nodeToString(exp), variable)) {
        // n might be numeric
        try {
          const nVal = safeEvaluate(nodeToString(exp), {});
          if (typeof nVal === 'number' && isFinite(nVal)) {
            if (Math.abs(nVal + 1) < 1e-12) {
              // x^-1 -> ln(abs(x)) ; represent as log(abs(x))
              return math.parse('log(abs(' + variable + '))');
            }
            const newExp = math.parse(String(nVal + 1));
            return new math.OperatorNode('/', 'divide', [
              new math.OperatorNode('^', 'pow', [math.parse(variable), newExp]),
              newExp
            ]);
          }
        } catch (e) { /* fall through */ }
        // symbolic exponent n: x^(n+1)/(n+1)
        const newExp = new math.OperatorNode('+', 'add', [exp, math.parse('1')]);
        return new math.OperatorNode('/', 'divide', [
          new math.OperatorNode('^', 'pow', [base, newExp]),
          newExp
        ]);
      }
      // a^x -> a^x / ln(a)
      if (!containsVariable(nodeToString(base), variable) && containsVariable(nodeToString(exp), variable)) {
        // only handle exp == variable
        if (exp.isSymbolNode && exp.name === variable) {
          return new math.OperatorNode('/', 'divide', [node, new math.FunctionNode('log', [base])]);
        }
      }
    }

    // Common functions
    if (node.isFunctionNode && node.args.length === 1) {
      const arg = node.args[0];
      const argStr = nodeToString(arg);
      const argIsVar = arg.isSymbolNode && arg.name === variable;
      const fname = node.name.toLowerCase();

      // handle simple f(x)
      if (argIsVar) {
        if (fname === 'sin') return new math.OperatorNode('-', 'unaryMinus', [new math.FunctionNode('cos', [arg])]);
        if (fname === 'cos') return new math.FunctionNode('sin', [arg]);
        if (fname === 'exp') return new math.FunctionNode('exp', [arg]);
        if (fname === 'sqrt') {
          // sqrt(x) = x^(1/2)
          return integrateNode(math.parse(variable + '^(1/2)'), variable);
        }
      }

      // handle f(a*x) basic cases
      if (arg.isOperatorNode && arg.op === '*' && arg.args.length === 2) {
        const a1 = arg.args[0];
        const a2 = arg.args[1];
        let coeffNode = null;
        let innerVar = null;
        if (!containsVariable(nodeToString(a1), variable) && a2.isSymbolNode && a2.name === variable) {
          coeffNode = a1; innerVar = a2;
        } else if (!containsVariable(nodeToString(a2), variable) && a1.isSymbolNode && a1.name === variable) {
          coeffNode = a2; innerVar = a1;
        }
        if (coeffNode && innerVar) {
          if (fname === 'sin') {
            return new math.OperatorNode('/', 'divide', [
              new math.OperatorNode('-', 'unaryMinus', [new math.FunctionNode('cos', [arg])]),
              coeffNode
            ]);
          }
          if (fname === 'cos') {
            return new math.OperatorNode('/', 'divide', [new math.FunctionNode('sin', [arg]), coeffNode]);
          }
          if (fname === 'exp') {
            return new math.OperatorNode('/', 'divide', [new math.FunctionNode('exp', [arg]), coeffNode]);
          }
        }
      }
    }

    // Polynomial term like a*x^n in n-ary product form is already handled, but handle general product of constant and power
    // Try to detect pattern: (const) * (x) or (const) * (x^n) etc by simplifying
    try {
      const simplified = math.simplify(node);
      if (nodeToString(simplified) !== nodeToString(node)) {
        return integrateNode(simplified, variable);
      }
    } catch (e) { /* ignore */ }

    throw new Error('این عبارت را نمی‌توانم به‌صورت نمادین انتگرال بگیرم.');
  }

  function solveIntegral(input) {
    let expr = input
      .replace(/^انتگرال\s*[:：]?\s*/i, '')
      .replace(/^integral\s*[:：]?\s*/i, '')
      .trim();

    // handle "انتگرال 2*x dx" or "نسبت به x"
    const relativeMatch = expr.match(/^(.*?)(?:\s+نسبت\s+به\s+([a-zA-Z]))\s*$/i);
    let variable = null;
    if (relativeMatch) {
      expr = relativeMatch[1].trim();
      variable = relativeMatch[2].trim();
    }
    const dxMatch = expr.match(/^(.*?)\s*d([a-zA-Z])\s*$/i);
    if (dxMatch) {
      expr = dxMatch[1].trim();
      variable = variable || dxMatch[2];
    }

    if (!expr) {
      return { error: true, type: 'خطا', message: 'عبارت انتگرال مشخص نیست.', tips: ['نمونه: انتگرال 3*x^2 + 2*x'] };
    }

    variable = variable || getPreferredVariable(expr) || detectVariable(expr);

    try {
      const node = math.parse(expr);
      const simplifiedInput = math.simplify(node);

      const integralNode = integrateNode(node, variable);
      const simplifiedIntegral = math.simplify(integralNode);
      const steps = [];
      steps.push({ text: 'تابع زیر انتگرال:', math: '∫ (' + nodeToString(simplifiedInput) + ') d' + variable });
      steps.push({ text: 'انتگرال‌گیری نسبت به ' + variable + ' انجام می‌شود.', math: '' });
      steps.push({ text: 'حاصل انتگرال نامعین:', math: nodeToString(integralNode) + ' + C' });
      if (nodeToString(integralNode) !== nodeToString(simplifiedIntegral)) {
        steps.push({ text: 'صورت ساده‌شده:', math: nodeToString(simplifiedIntegral) + ' + C' });
      }

      // Verification by differentiating back
      try {
        const back = math.simplify(math.derivative(simplifiedIntegral, variable));
        steps.push({ text: 'بررسی (مشتق گرفتن از جواب):', math: nodeToString(back) });
      } catch (e) { /* ignore */ }

      return {
        type: 'انتگرال نامعین',
        answer: nodeToString(simplifiedIntegral) + ' + C',
        steps: steps,
        note: 'ثابت انتگرال (C) اضافه شده است.'
      };
    } catch (err) {
      return { error: true, type: 'خطا', message: 'در محاسبه انتگرال مشکلی پیش آمد: ' + friendlyError(err), tips: ['نمونه: انتگرال 3*x^2 + 2*x', 'برای عبارت‌های ساده چندجمله‌ای نتیجه دقیق‌تر است.'] };
    }
  }

  function solveSimplify(input) {
    let expr = input
      .replace(/^ساده\s*کن\s*[:：]?\s*/i, '')
      .replace(/^simplify\s*[:：]?\s*/i, '')
      .trim();
    if (!expr) {
      return { error: true, type: 'خطا', message: 'عبارتی برای ساده‌سازی وارد نشده است.', tips: ['نمونه: ساده کن (x^2 - 9)/(x - 3)'] };
    }

    // جایگذاری مقادیر توضیحات تکمیلی پیش از ساده‌سازی
    const subs = (activeContext && activeContext.substitutions) || {};
    const hasSub = Object.keys(subs).some(function (k) {
      return new RegExp('\\b' + k + '\\b').test(expr);
    });
    if (hasSub) {
      const substituted = substituteInExpression(expr, subs);
      const res = solveEvaluate(substituted);
      if (!res.error) {
        res.steps = [{ text: 'مقادیر اعلام‌شده در توضیحات جایگذاری شد:', math: substituted }]
          .concat(Array.isArray(res.steps) ? res.steps : []);
        return res;
      }
    }

    try {
      const node = math.parse(expr);
      const simplified = math.simplify(node);
      const rationalized = tryRationalize(node);

      const steps = [];
      steps.push({ text: 'عبارت اولیه:', math: nodeToString(node) });
      steps.push({ text: 'ساده‌سازی عبارت انجام شد.', math: '' });

      let answer = nodeToString(simplified);
      let extraStep = '';

      // Polynomial cancellation for ratios like (x^2 - 9)/(x - 3)
      if (node.isOperatorNode && node.op === '/' && node.args.length === 2) {
        const variable = detectVariable(expr);
        const numCoeffs = extractPolynomialCoeffs(node.args[0], variable);
        const denCoeffs = extractPolynomialCoeffs(node.args[1], variable);
        if (numCoeffs && denCoeffs) {
          const div = polynomialDivide(numCoeffs, denCoeffs);
          if (div && div.remainder.length === 1 && Math.abs(div.remainder[0]) < 1e-9) {
            const cancelled = coeffsToExpression(div.quotient, variable);
            if (cancelled !== nodeToString(node)) {
              extraStep = cancelled;
              answer = cancelled;
            }
          }
        }
      }

      steps.push({ text: 'حاصل ساده‌شده:', math: answer });
      if (extraStep && rationalized && rationalized !== answer && rationalized !== nodeToString(node)) {
        steps.push({ text: 'صورت گویا/جمع‌بسته:', math: rationalized });
      }

      // If numeric, also evaluate
      if (!/[a-zA-Z]/.test(answer.replace(/\b(sin|cos|tan|log|sqrt|abs|pi|e)\b/g, ''))) {
        try {
          const val = safeEvaluate(answer, {});
          if (isNumericResult(val)) {
            steps.push({ text: 'مقدار عددی:', math: valueToString(val) });
          }
        } catch (e) { /* ignore */ }
      }

      return {
        type: 'ساده‌سازی',
        answer: answer,
        steps: steps
      };
    } catch (err) {
      return { error: true, type: 'خطا', message: 'در ساده‌سازی مشکلی پیش آمد: ' + friendlyError(err), tips: ['نمونه: ساده کن (x^2 - 9)/(x - 3)'] };
    }
  }

  function tryRationalize(node) {
    try {
      if (typeof math.rationalize === 'function') {
        return nodeToString(math.rationalize(node));
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function solveEvaluate(input) {
    const expr = input.trim();
    try {
      // If expression contains '=' but wasn't caught, treat carefully
      if (expr.includes('=')) {
        return solveEquation(expr);
      }

      const node = math.parse(expr);

      // جایگذاری مقادیری که کاربر در توضیحات تکمیلی داده است (مثلاً x = 3)
      const subs = (activeContext && activeContext.substitutions) || {};
      const hasSub = Object.keys(subs).some(function (k) {
        return new RegExp('\\b' + k + '\\b').test(expr);
      });
      if (hasSub) {
        const substituted = substituteInExpression(expr, subs);
        const subSimplified = math.simplify(math.parse(substituted));
        const stillSymbolic = /[a-zA-Z]/.test(nodeToString(subSimplified).replace(/\b(pi|e|i|Infinity|NaN)\b/g, ''));
        const subSteps = [{ text: 'عبارت ورودی:', math: nodeToString(node) }];
        subSteps.push({ text: 'مقادیر اعلام‌شده در توضیحات جایگذاری شد:', math: substituted });
        if (!stillSymbolic) {
          const subVal = applyPrecision(valueToString(safeEvaluate(substituted, {})));
          subSteps.push({ text: 'نتیجه نهایی:', math: subVal });
          return {
            type: 'محاسبه عددی',
            answer: subVal,
            steps: subSteps
          };
        }
        const subSimpStr = nodeToString(subSimplified);
        subSteps.push({ text: 'پس از ساده‌سازی:', math: subSimpStr });
        return {
          type: 'عبارت نمادین',
          answer: subSimpStr,
          steps: subSteps,
          note: 'برای رسیدن به عدد، مقدار متغیرهای باقی‌مانده را در توضیحات تکمیلی بنویسید.'
        };
      }

      const simplified = math.simplify(node);
      const hasVars = /[a-zA-Z]/.test(nodeToString(simplified).replace(/\b(pi|e|i|Infinity|NaN)\b/g, ''));

      // If it has variables (other than constants), try to simplify
      if (hasVars) {
        // Maybe it's an expression to simplify
        const steps = [];
        steps.push({ text: 'عبارت ورودی:', math: nodeToString(node) });
        const simpStr = nodeToString(simplified);
        if (simpStr !== nodeToString(node)) {
          steps.push({ text: 'عبارت ساده شد:', math: simpStr });
        } else {
          steps.push({ text: 'این عبارت نمادین است و مقدار عددی مشخصی ندارد (مگر متغیرها مقداردهی شوند).', math: '' });
        }

        // Try evaluate with common assumptions? no. Just return simplified.
        return {
          type: 'عبارت نمادین',
          answer: simpStr,
          steps: steps,
          note: 'برای محاسبه عددی، مقدار متغیرها را جایگذاری کنید یا یک معادله با علامت = وارد کنید.'
        };
      }

      // Numeric evaluation
      const value = safeEvaluate(nodeToString(node), {});
      const valueStr = applyPrecision(valueToString(value));
      const simpStr = nodeToString(simplified);

      const steps = [];
      steps.push({ text: 'عبارت ورودی:', math: nodeToString(node) });
      if (simpStr !== nodeToString(node)) {
        steps.push({ text: 'صورت ساده‌شده عبارت:', math: simpStr });
      }
      steps.push({ text: 'محاسبه انجام شد.', math: '' });
      steps.push({ text: 'نتیجه نهایی:', math: valueStr });

      return {
        type: 'محاسبه عددی',
        answer: valueStr,
        steps: steps
      };
    } catch (err) {
      return { error: true, type: 'خطا', message: 'نتوانستم این عبارت را محاسبه کنم: ' + friendlyError(err), tips: [
        'از نمادهای استاندارد استفاده کنید: * برای ضرب، / برای تقسیم، ^ برای توان.',
        'برای معادله از علامت = استفاده کنید. مثال: 2*x+5=17'
      ] };
    }
  }

  function solveCalculationKeyword(input) {
    let expr = input.replace(/^محاسبه\s*[:：]?\s*/i, '').trim();
    if (!expr) {
      return { error: true, type: 'خطا', message: 'عبارتی برای محاسبه وارد نشده است.', tips: ['نمونه: محاسبه (25 + 17) * 3 / 2'] };
    }
    return solveEvaluate(expr);
  }

  function friendlyError(err) {
    const msg = (err && err.message) ? String(err.message) : String(err);
    // Clean up a bit
    return msg
      .replace(/\(char \d+\)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  }

  // Main router
  // ------------------------------------
  function solve(rawInput) {
    const normalized = normalizeInput(rawInput);
    const cleaned = stripPrefix(normalized);

    if (!cleaned) {
      return {
        error: true,
        type: 'خطا',
        message: 'لطفاً یک مسئله ریاضی وارد کنید.',
        tips: ['می‌توانید یک معادله، مشتق، انتگرال یا عبارت عددی وارد کنید.']
      };
    }

    // Route by intent
    if (/^(مشتق|derivative)(?:\s|$|:|：)/i.test(cleaned)) {
      return solveDerivative(cleaned);
    }
    if (/^(انتگرال|integral)(?:\s|$|:|：)/i.test(cleaned)) {
      return solveIntegral(cleaned);
    }
    if (/^ساده\s*کن(?:\s|$|:|：)/i.test(cleaned) || /^simplify\b/i.test(cleaned)) {
      return solveSimplify(cleaned);
    }
    if (/^محاسبه(?:\s|$|:|：)/i.test(cleaned)) {
      return solveCalculationKeyword(cleaned);
    }

    // Equation?
    if (cleaned.includes('=')) {
      return solveEquation(cleaned);
    }

    // Default: evaluate/simplify
    return solveEvaluate(cleaned);
  }

  // ------------------------------------
  // Rendering
  // ------------------------------------
  function renderResult(result, originalInput) {
    if (result.error) {
      setBadge('خطا', 'error');
      lastResultText = 'خطا: ' + result.message;
      resultBody.innerHTML =
        '<div class="result-content">' +
          '<div class="error-box">' +
            '<div class="error-title">' +
              '<span aria-hidden="true">!</span>' +
              '<span>مشکلی پیش آمد</span>' +
            '</div>' +
            '<p class="error-msg">' + escapeHtml(result.message || 'خطای نامشخص') + '</p>' +
            (result.tips && result.tips.length ?
              '<ul class="error-tips">' + result.tips.map(function (t) { return '<li>' + escapeHtml(t) + '</li>'; }).join('') + '</ul>'
              : '') +
          '</div>' +
        '</div>';
      return;
    }

    setBadge('حل شد', '');

    const ctx = activeContext;
    const steps = Array.isArray(result.steps) ? result.steps : [];
    const showSteps = !(ctx && ctx.brief);
    const typeLabel = result.type || 'نتیجه';
    const answer = result.answer != null ? String(result.answer) : '';
    const answerIsLong = answer.length > 42;

    // Build copy text
    let copyText = 'مسئله: ' + originalInput + '\n';
    if (ctx && ctx.raw) {
      copyText += 'توضیحات تکمیلی: ' + ctx.raw + '\n';
      if (ctx.hints.length) copyText += 'موارد لحاظ‌شده: ' + ctx.hints.join(' | ') + '\n';
    }
    copyText += 'نوع: ' + typeLabel + '\n';
    copyText += 'جواب: ' + answer + '\n';
    if (showSteps && steps.length) {
      copyText += '\nمراحل حل:\n';
      steps.forEach(function (s, i) {
        copyText += (i + 1) + '. ' + s.text;
        if (s.math) copyText += '\n   ' + s.math;
        copyText += '\n';
      });
    }
    if (result.note) {
      copyText += '\nنکته: ' + result.note + '\n';
    }
    if (ctx && ctx.detailed && !result.error) {
      copyText += '\nتوضیح ساده‌تر: ' + simpleExplanation(result) + '\n';
    }
    lastResultText = copyText.trim();

    let stepsHtml = '';
    if (showSteps && steps.length) {
      stepsHtml =
        '<div class="steps-block">' +
          '<h3 class="steps-title">مراحل حل</h3>' +
          '<ol class="steps-list">' +
            steps.map(function (s, i) {
              const mathHtml = s.math
                ? '<div class="step-math">' + escapeHtml(s.math) + '</div>'
                : '';
              return (
                '<li class="step-item">' +
                  '<div class="step-num">' + (i + 1) + '</div>' +
                  '<div class="step-body">' +
                    '<p class="step-text">' + escapeHtml(s.text || '') + '</p>' +
                    mathHtml +
                  '</div>' +
                '</li>'
              );
            }).join('') +
          '</ol>' +
        '</div>';
    }

    const notes = [];
    if (result.note) notes.push('<strong>نکته:</strong> ' + escapeHtml(result.note));
    if (ctx && ctx.detailed && !result.error) {
      notes.push('<strong>توضیح ساده‌تر:</strong> ' + escapeHtml(simpleExplanation(result)));
    }
    if (ctx && ctx.brief && !result.error) {
      notes.push('طبق توضیحات شما، فقط پاسخ نهایی نمایش داده شد.');
    }
    let contextHtml = '';
    if (ctx && ctx.raw) {
      contextHtml =
        '<div class="context-summary">' +
          '<strong>توضیحات شما لحاظ شد:</strong> ' +
          '<span class="context-quote">' + escapeHtml(ctx.raw) + '</span>' +
          (ctx.hints.length ? '<br /><small>' + escapeHtml(ctx.hints.join(' · ')) + '</small>' : '') +
        '</div>';
    }
    const noteHtml = notes.length
      ? '<div class="result-note">' + notes.join('<br />') + '</div>'
      : '';

    const contextPill = (ctx && ctx.raw)
      ? '<span class="meta-pill context">توضیحات لحاظ شد</span>'
      : '';
    const stepPill = (showSteps && steps.length)
      ? '<span class="meta-pill">نمایش گام‌به‌گام</span>'
      : '';

    resultBody.innerHTML =
      '<div class="result-content">' +
        '<div class="result-meta">' +
          '<span class="meta-pill type">' + escapeHtml(typeLabel) + '</span>' +
          contextPill +
          stepPill +
        '</div>' +
        '<div class="answer-box">' +
          '<span class="answer-label">جواب نهایی</span>' +
          '<div class="answer-value' + (answerIsLong ? ' small' : '') + '">' + escapeHtml(answer) + '</div>' +
        '</div>' +
        stepsHtml +
        noteHtml +
        contextHtml +
      '</div>';
  }

  function renderLoading() {
    setBadge('در حال حل...', 'busy');
    resultBody.innerHTML =
      '<div class="empty-state">' +
        '<div class="empty-icon" aria-hidden="true">...</div>' +
        '<h3>در حال پردازش مسئله</h3>' +
        '<p>لطفاً کمی صبر کنید.</p>' +
      '</div>';
  }

  // ------------------------------------
  // Actions
  // ------------------------------------
  function solveLocally(raw) {
    try {
      return solve(raw);
    } catch (err) {
      return {
        error: true,
        type: 'خطا',
        message: 'خطای غیرمنتظره: ' + friendlyError(err),
        tips: ['صورت مسئله را بررسی کنید و دوباره تلاش کنید.']
      };
    }
  }

  function handleSolve() {
    if (solveTimer) {
      window.clearTimeout(solveTimer);
      solveTimer = null;
    }
    const raw = inputEl.value || '';
    if (!raw.trim()) {
      activeContext = parseContext(contextEl.value);
      renderResult({ error: true, type: 'خطا', message: 'لطفاً ابتدا صورت مسئله را وارد کنید.', tips: ['مثال: 2*x + 5 = 17'] }, raw);
      inputEl.focus();
      return;
    }

    activeContext = parseContext(contextEl.value);
    renderLoading();

    // Small async tick so UI updates
    solveTimer = window.setTimeout(function () {
      solveTimer = null;
      const result = solveLocally(raw);
      renderResult(result, raw.trim());
    }, 60);
  }

  function handleClear() {
    if (solveTimer) {
      window.clearTimeout(solveTimer);
      solveTimer = null;
    }
    inputEl.value = '';
    contextEl.value = '';
    activeContext = null;
    lastResultText = '';
    removeImage();
    setBadge('آماده', '');
    resultBody.innerHTML =
      '<div class="empty-state">' +
        '<div class="empty-icon" aria-hidden="true">∑</div>' +
        '<h3>هنوز مسئله‌ای وارد نشده</h3>' +
        '<p>یک مسئله ریاضی بنویس یا روی یکی از نمونه‌ها کلیک کن تا جواب کامل را اینجا ببینی.</p>' +
      '</div>';
    inputEl.focus();
  }

  async function handleCopy() {
    const text = lastResultText || '';
    if (!text) return;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        // Fallback
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showCopied();
    } catch (e) {
      // Silent fail
    }
  }

  function showCopied() {
    copyBtn.classList.add('copied');
    const span = copyBtn.querySelector('span');
    const original = span ? span.textContent : '';
    if (span) span.textContent = 'کپی شد';
    window.setTimeout(function () {
      copyBtn.classList.remove('copied');
      if (span) span.textContent = original || 'کپی';
    }, 1400);
  }

  function handleChipClick(e) {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    const example = btn.getAttribute('data-example') || btn.textContent || '';
    inputEl.value = example;
    inputEl.focus();
    // Auto-solve for convenience
    handleSolve();
  }

  function insertAtCursor(text, suffix) {
    const start = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : inputEl.value.length;
    const end = typeof inputEl.selectionEnd === 'number' ? inputEl.selectionEnd : start;
    const before = inputEl.value.slice(0, start);
    const selected = inputEl.value.slice(start, end);
    const after = inputEl.value.slice(end);

    if (suffix) {
      inputEl.value = before + text + selected + suffix + after;
      const caret = start + text.length + selected.length;
      inputEl.setSelectionRange(caret, caret);
    } else {
      inputEl.value = before + text + selected + after;
      const caret = start + text.length;
      inputEl.setSelectionRange(caret, caret);
    }

    inputEl.focus();
  }

  function handleKeyboardClick(e) {
    const btn = e.target.closest('.kbd-key');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'backspace') {
      const start = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : inputEl.value.length;
      const end = typeof inputEl.selectionEnd === 'number' ? inputEl.selectionEnd : start;
      if (start !== end) {
        inputEl.value = inputEl.value.slice(0, start) + inputEl.value.slice(end);
        inputEl.setSelectionRange(start, start);
      } else if (start > 0) {
        inputEl.value = inputEl.value.slice(0, start - 1) + inputEl.value.slice(end);
        inputEl.setSelectionRange(start - 1, start - 1);
      }
      inputEl.focus();
      return;
    }

    const insert = btn.getAttribute('data-insert') || '';
    const suffix = btn.getAttribute('data-suffix') || '';
    insertAtCursor(insert, suffix);
  }

  // ------------------------------------
  // Image upload & local OCR (Tesseract.js)
  // ------------------------------------
  function setProgress(pct, text) {
    uploadProgress.hidden = false;
    progressFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    progressText.textContent = text || '';
  }

  function setPreviewStatus(text, state) {
    previewStatus.textContent = text;
    previewStatus.className = 'preview-status' + (state ? ' ' + state : '');
  }

  function showUploadNote(text) {
    uploadNote.textContent = text;
    uploadNote.hidden = !text;
  }

  function removeImage() {
    currentImageFile = null;
    imageInput.value = '';
    if (previewObjectUrl) {
      try { URL.revokeObjectURL(previewObjectUrl); } catch (e) { /* ignore */ }
      previewObjectUrl = null;
    }
    previewImg.removeAttribute('src');
    uploadPreview.hidden = true;
    uploadPlaceholder.hidden = false;
    uploadProgress.hidden = true;
    uploadNote.hidden = true;
    setPreviewStatus('', '');
    ocrBusy = false;
  }

  function handleImageFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      showUploadNote('لطفاً یک فایل تصویری (JPG، PNG یا WebP) انتخاب کنید.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showUploadNote('حجم عکس بیشتر از ۱۵ مگابایت است؛ عکس کوچک‌تری بفرستید.');
      return;
    }

    if (previewObjectUrl) {
      try { URL.revokeObjectURL(previewObjectUrl); } catch (e) { /* ignore */ }
    }
    currentImageFile = file;
    previewObjectUrl = URL.createObjectURL(file);
    previewImg.src = previewObjectUrl;
    previewName.textContent = file.name || 'تصویر مسئله';
    uploadPlaceholder.hidden = true;
    uploadPreview.hidden = false;
    uploadNote.hidden = true;
    runOCR();
  }

  function cleanOCRText(raw) {
    if (!raw) return '';
    let s = normalizeInput(raw);

    // تصحیح اشتباهات معمول OCR در اعداد و حذف نویزهای غیرریاضی
    s = s.replace(/√/g, 'sqrt ');
    s = s.replace(/(\d)\s*[Oo]\s*(\d)/g, function (_m, a, b) { return a + '0' + b; });
    s = s.replace(/(\d)\s*[lLI]\s*(\d)/g, function (_m, a, b) { return a + '1' + b; });
    // OCR گاهی x را به‌صورت X بزرگ می‌خواند؛ یکسان‌سازی می‌کنیم
    s = s.replace(/X/g, 'x');
    // OCR گاهی علامت ^ را به‌صورت «4» بین دو رقم می‌خواند (مثلاً x^2 → x42)
    s = s.replace(/([a-zA-Z])4([0-9])/g, '$1^$2');
    s = s.replace(/[^\u0600-\u06FFa-zA-Z0-9+\-*/^=().,%\s]/g, ' ');
    s = s.replace(/[{}[\]]/g, ' ');
    s = s.replace(/\s+/g, ' ');

    // در عبارات راست‌به‌چپ، گاهی کلمه فرمان انتهای خط می‌آید؛ آن را به ابتدا برمی‌گردانیم
    const keyword = s.match(/(مشتق|انتگرال|ساده کن|محاسبه)/);
    if (keyword && s.indexOf(keyword[0]) > 0) {
      s = keyword[0] + ' ' + s.replace(keyword[0], ' ').trim();
    }

    const lines = s.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    let best = '';
    for (let i = 0; i < lines.length; i++) {
      if (/[=+\-*/^()]/.test(lines[i])) {
        best = lines[i];
        break;
      }
    }
    if (!best) best = lines.join(' ');
    best = best.replace(/[.\s،,؛:]+$/, '').trim();
    return convertPrefixFunctions(best);
  }

  async function getOcrWorker() {
    if (ocrWorker) return ocrWorker;
    if (typeof Tesseract === 'undefined' || typeof Tesseract.createWorker !== 'function') {
      throw new Error('موتور تشخیص متن بارگذاری نشده است.');
    }
    setProgress(8, 'در حال بارگذاری موتور تشخیص متن (اولین بار کمی طول می‌کشد)...');
    ocrWorker = await Promise.race([
      Tesseract.createWorker('eng+fas', 1, {
        workerBlobURL: false,
        cacheMethod: 'none',
        workerPath: 'vendor/worker.min.js',
        corePath: 'vendor',
        langPath: 'vendor/lang',
        gzip: true,
        logger: function (m) {
          const status = m && m.status ? String(m.status) : '';
          if (status.indexOf('loading language') !== -1) {
            setProgress(18, 'در حال بارگذاری زبان‌های فارسی و انگلیسی...');
          } else if (status.indexOf('initializing') !== -1) {
            setProgress(28, 'در حال آماده‌سازی تشخیص متن...');
          } else if (status === 'recognizing text') {
            setProgress(32 + Math.round((m.progress || 0) * 62), 'در حال خواندن متن عکس...');
          }
        }
      }),
      new Promise(function (_resolve, reject) {
        window.setTimeout(function () {
          reject(new Error('زمان بارگذاری موتور تشخیص متن به پایان رسید (محدودیت امنیتی محیط پیش‌نمایش).'));
        }, 20000);
      })
    ]);
    return ocrWorker;
  }

  async function runOCR() {
    if (!currentImageFile || ocrBusy) return;
    ocrBusy = true;
    rescanBtn.disabled = true;
    setProgress(5, 'در حال شروع تشخیص متن...');
    setPreviewStatus('در حال خواندن متن عکس...', '');
    showUploadNote('');

    try {
      const worker = await getOcrWorker();
      const result = await worker.recognize(currentImageFile);
      const text = cleanOCRText(result && result.data ? result.data.text : '');

      if (!text || text.length < 2 || !/[0-9a-zA-Z=+\-*/^()]/.test(text)) {
        setPreviewStatus('متن واضحی پیدا نشد', 'err');
        showUploadNote('نتوانستم متن مسئله را از عکس بخوانم. عکس واضح‌تر بفرستید یا صورت مسئله را در فیلد بالا تایپ کنید.');
        return;
      }

      inputEl.value = text;
      setPreviewStatus('متن استخراج و حل شد ✓', 'ok');
      showUploadNote('متن خوانده‌شده در فیلد «صورت مسئله» قرار گرفت: «' + text + '». اگر بخشی از آن اشتباه خوانده شده، آن را اصلاح و دوباره «حل کن» را بزنید.');
      handleSolve();
    } catch (err) {
      const msg = friendlyError(err);
      const isSandbox = /Content Security policy|unsafe-eval|CompileError|زمان بارگذاری/i.test(msg);
      setPreviewStatus('تشخیص خودکار در دسترس نبود', 'err');
      showUploadNote(isSandbox
        ? 'موتور تشخیص متن در این محیط پیش‌نمایش به دلیل محدودیت امنیتی (اجرای WebAssembly) فعال نشد. برای استفاده آفلاین از آپلود عکس، صفحه را روی یک سرور محلی یا هاست با آدرس http/https باز کنید؛ تا آن موقع می‌توانید صورت مسئله را تایپ کنید.'
        : 'مشکل در تشخیص متن: ' + msg + ' — می‌توانید صورت مسئله را دستی وارد کنید.');
      inputEl.focus();
    } finally {
      ocrBusy = false;
      rescanBtn.disabled = false;
      uploadProgress.hidden = true;
    }
  }

  // ------------------------------------
  // Events
  // ------------------------------------
  solveBtn.addEventListener('click', handleSolve);
  clearBtn.addEventListener('click', handleClear);
  copyBtn.addEventListener('click', handleCopy);
  chipsContainer.addEventListener('click', handleChipClick);
  mathKeyboard.addEventListener('click', handleKeyboardClick);

  // آپلود عکس (کلیک، کشیدن و رها کردن، و دکمه‌های پیش‌نمایش)
  uploadZone.addEventListener('click', function (e) {
    if (e.target.closest('button')) return;
    imageInput.click();
  });

  uploadZone.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button')) {
      e.preventDefault();
      imageInput.click();
    }
  });

  imageInput.addEventListener('change', function () {
    handleImageFile(imageInput.files && imageInput.files[0]);
  });

  ['dragenter', 'dragover'].forEach(function (evt) {
    uploadZone.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      uploadZone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(function (evt) {
    uploadZone.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      uploadZone.classList.remove('dragover');
    });
  });

  uploadZone.addEventListener('drop', function (e) {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length) handleImageFile(dt.files[0]);
  });

  rescanBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    runOCR();
  });

  changeImgBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    imageInput.click();
  });

  removeImgBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    removeImage();
  });

  [inputEl, contextEl].forEach(function (el) {
    el.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSolve();
      }
    });
  });

  // Initial focus for convenience
  window.setTimeout(function () {
    try { inputEl.focus(); } catch (e) { /* ignore */ }
  }, 200);

})();
