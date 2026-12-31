// Sem JavaScript o título já nasce certo; com ele, começa com a palavra que vai ser riscada.
for (const e of document.querySelectorAll('.vt-vira')) if (!matchMedia('(prefers-reduced-motion: reduce)').matches) e.textContent = e.dataset.antes;
