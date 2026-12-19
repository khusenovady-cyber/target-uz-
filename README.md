# target.uz — shaxsiy landing

1 sahifali sayt (o'zbek tilida), iOS uslubidagi dizayn, sof HTML/CSS/JS. Forma uchun Cloudflare Pages Functions.

## Tuzilma

```
public/                  ← sayt (shu papka hostingga chiqadi)
  index.html             ← asosiy sahifa
  privacy.html           ← maxfiylik siyosati
  assets/css/style.css   ← dizayn (yuqorida --accent rangi)
  assets/js/config.js    ← Telegram (khusenoovv), Instagram, GA4 ID  ← TO'LDIRING
  assets/js/main.js      ← GA4 hodisalari, forma, animatsiya
  assets/img/            ← favicon.svg, og.png (ulashishdagi rasm)
  checklist/             ← chek-list-uz.pdf
  robots.txt, sitemap.xml, _headers
functions/api/
  lead.js                ← POST /api/lead: lid → Telegram bot
```

## Ishga tushirishdan oldin almashtiriladigan joylar

1. `public/assets/js/config.js`: `instagramUsername`, `ga4Id`.
2. `DOMEN.uz` so'zini haqiqiy domenga almashtiring (index.html, robots.txt, sitemap.xml).
3. `public/assets/css/style.css` boshidagi `--accent`: brend rangi.
4. Logo: hozir "Abdullo" yozuvi. SVG logo kelgach header va footer'dagi `.logo` ichiga qo'yiladi.

## Hosting: Cloudflare Pages

1. Cloudflare akkaunt oching (bepul tarif yetadi).
2. Workers & Pages → Create → Pages → loyihani yuklang (GitHub orqali yoki `npx wrangler pages deploy public`).
   - Build command: bo'sh. Output directory: `public`. `functions/` papkasi loyiha ildizida qoladi.
3. Settings → Variables and Secrets (Production) ga qo'shing:

| Nomi | Qayerdan olinadi |
|---|---|
| `TELEGRAM_BOT_TOKEN` | @BotFather → /newbot |
| `TELEGRAM_CHAT_ID` | Botga /start yozing, keyin `https://api.telegram.org/bot<TOKEN>/getUpdates` da `chat.id` |

Token va kalitlarni hech qachon kodga yozmang, faqat shu yerga.

## Domen (.uz)

1. cctld.uz saytidagi akkreditlangan registratorlardan biri orqali domen oling.
2. Cloudflare Pages → Custom domains → domenni qo'shing va ko'rsatilgan DNS yozuvlarini registrator panelida kiriting. SSL avtomatik.

## Analitika (GA4)

- Admin → DebugView da hodisalarni tekshiring.
- `telegram_click` (parametr `placement`: header, hero, service, checklist, final, footer, mobile_bar) va `generate_lead` ni Admin → Events da **Key event** qilib belgilang.
- Meta Pixel va CAPI hozircha o'chirilgan. Keyin kerak bo'lsa qayta qo'shiladi.
