const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

function load(file, overrides = {}) {
  const target = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2020, esModuleInterop: true,
  } }).outputText
  new Function('require', 'module', 'exports', code)(name =>
    Object.hasOwn(overrides, name) ? overrides[name] : require(name), target, target.exports)
  return target.exports
}

const View = load('src/components/admin/AuditOutcome.tsx', {
  '@/lib/chinese': load('src/lib/chinese.ts'),
}).default
const render = (outcome, source) => renderToStaticMarkup(React.createElement(View, { outcome, source }))
const demo = render('failed', 'demo.activity')
assert.ok(demo.includes('示範資料／非真實交易'))
assert.ok(demo.includes('沒有實際付款可重試'))
assert.ok(demo.includes('<code>failed</code>'))
assert.ok(demo.includes('失敗'))
const real = render('failed', 'payment.webhook')
assert.ok(real.includes('失敗'))
assert.ok(!real.includes('非真實交易'))
assert.ok(!real.includes('沒有實際付款可重試'))
assert.ok(render('denied', 'auth.authorization').includes('存取遭拒'))
assert.ok(render('initiated', 'payment.checkout').includes('不表示最終成功或失敗'))
assert.ok(render('provider_pending', 'payment.webhook').includes('<code>provider_pending</code>'))
console.log('PASS: demo and real failure distinction, unchanged raw outcomes, denied/initiated semantics and unknown outcome preservation.')
