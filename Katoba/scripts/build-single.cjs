// Собирает весь проект в один HTML (React UMD + Tailwind CDN) для просмотра без установки.
// Использование: node scripts/build-single.cjs out.html
const fs = require('fs'), path = require('path');
let ts; try { ts = require('typescript'); } catch { ts = require('/opt/npm-global/lib/node_modules/typescript'); }
const src = p => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
const order = ['config.ts','data/catalog.ts',...fs.readdirSync(path.join(__dirname, '..', 'src', 'data', 'lessons')).filter(f => f !== 'index.ts').sort().map(f => 'data/lessons/' + f),'data/lessons/index.ts','data/content.ts','data/prep.ts','store.tsx','components/ui.tsx','components/QuestionCard.tsx','components/Jp.tsx','components/Footer.tsx','pages/Home.tsx','pages/Learn.tsx','pages/Practice.tsx','pages/Runner.tsx','pages/Review.tsx','pages/Profile.tsx','pages/Tools.tsx','pages/Prep.tsx','pages/Auth.tsx','App.tsx'];
let code = 'const { useState, useEffect, createContext, useContext, useRef } = React;\n';
for (const f of order) code += src(f).replace(/^import .*$/gm, '').replace(/^export default /gm, '').replace(/^export /gm, '') + '\n';
code += "ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));";
const js = ts.transpileModule(code, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.None } }).outputText.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Katoba — японский шаг за шагом</title>
<meta name="claude:search" content="Каркас учебной платформы для подготовки к экзамену JLPT N5–N1 на русском языке: главная с обратным отсчётом, каталог учебников и уроков, три режима практики (быстрая, обучение, реальный экзамен), повторение, профиль и инструменты. Учебного контента пока нет, только структура.">
<script src="https://cdn.tailwindcss.com/3.4.17"></script>
<style>:root{--bg:#f8fafc;--fg:#0f172a;color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,"Noto Sans JP","Segoe UI",sans-serif}body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:20;background:#fff}header.sticky{top:env(safe-area-inset-top,0px)}rt{font-size:.5em;color:#64748b;font-weight:400}*{-webkit-tap-highlight-color:transparent}input[type=date],select{-webkit-appearance:none;appearance:none;background-color:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:.5rem;padding:.5rem .75rem;min-height:2.5rem;font:inherit}select{padding-right:2rem;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='M1 1l5 5 5-5'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right .75rem center}input[type=date]::-webkit-date-and-time-value{text-align:left}input:focus,select:focus{outline:2px solid #fb7185;outline-offset:1px}</style>
</head><body><div id="root"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js"></script>
<script>
${js}
</script></body></html>`;
fs.writeFileSync(process.argv[2] || 'katoba.html', html);
console.log('OK', html.length, 'bytes');
