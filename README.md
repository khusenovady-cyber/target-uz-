# target.uz — shaxsiy landing

1 sahifali sayt (o'zbek tilida), iOS uslubidagi dizayn, sof HTML/CSS/JS. Cloudflare Worker (statik sayt + ariza formasi + Telegram AI agent + /admin panel).

## Tuzilma

```
public/                  ← sayt (shu papka hostingga chiqadi)
  index.html             ← asosiy sahifa
  privacy.html           ← maxfiylik siyosati
  assets/css/style.css   ← dizayn (yuqorida --accent rangi)
  assets/js/config.js    ← Telegram (khusenoovv), Instagram, GA4 ID  ← TO'LDIRING
  assets/js/main.js      ← GA4 hodisalari, forma, animatsiya
  assets/img/            ← favicon.svg, og.png (ulashishdagi rasm)
  robots.txt, sitemap.xml, _headers
src/                     ← Worker (build yo'q)
  index.js               ← yo'naltirish: /api/lead, /api/telegram, /api/setup, /admin*, qolgani → public/
  lead.js                ← POST /api/lead: lid → Telegram bot
  agent.js               ← AI agent miyasi (Claude yoki Gemini), suhbat tarixi KV'da
  telegram.js            ← Telegram webhook, egasining /admin buyrug'i, setup
  admin.js, admin.html   ← /admin panel: AGENT.md va BILIM.md ni tahrirlash, provayder tanlash
AGENT.md, BILIM.md       ← agent yo'riqnomasi va bilim bazasi (zaxira nusxa; ishlayotgani KV'da)
wrangler.jsonc           ← Worker sozlamalari
```

## Ishga tushirishdan oldin almashtiriladigan joylar

1. `public/assets/js/config.js`: `instagramUsername`, `ga4Id`.
2. `DOMEN.uz` so'zini haqiqiy domenga almashtiring (index.html, robots.txt, sitemap.xml).
3. `public/assets/css/style.css` boshidagi `--accent`: brend rangi.
4. Logo: hozir "Abdullo" yozuvi. SVG logo kelgach header va footer'dagi `.logo` ichiga qo'yiladi.

## Hosting: Cloudflare Worker (GitHub orqali)

1. KV ombori (`CHATS`) birinchi deploy'da avtomatik yaratiladi, qo'lda hech narsa qilish shart emas.
2. Workers & Pages → Create → **Import a repository** → shu repo. Build command: bo'sh. Deploy command: `npx wrangler deploy`.
3. Worker → Settings → Variables and Secrets ga qo'shing (turi: Secret):

| Nomi | Qayerdan olinadi |
|---|---|
| `TELEGRAM_BOT_TOKEN` | @BotFather → /newbot |
| `TELEGRAM_CHAT_ID` | lid va ogohlantirishlar tushadigan chat (botga /start yozing, keyin `https://api.telegram.org/bot<TOKEN>/getUpdates` da `chat.id`) |
| `TELEGRAM_OWNER_ID` | sizning shaxsiy Telegram id'ingiz (@userinfobot aytadi) |
| `TELEGRAM_WEBHOOK_SECRET` | o'zingiz o'ylab topasiz: 32+ belgi, faqat `A-Z a-z 0-9 _ -` |
| `ANTHROPIC_API_KEY` | platform.claude.com → API keys |
| `GEMINI_API_KEY` | ixtiyoriy, aistudio.google.com (Gemini ishlatsangiz) |

4. Bot webhook'i avtomatik ulanadi: Worker har 5 daqiqada tekshiradi va kerak bo'lsa `PUBLIC_HOST` (wrangler.jsonc) manziliga o'rnatadi. Darhol ulash kerak bo'lsa: `https://<manzil>/api/setup?key=<TELEGRAM_WEBHOOK_SECRET>`. Domen ulanganda `PUBLIC_HOST` ni almashtiring.
5. Botga shaxsiy chatda `/admin` yozing → 5 daqiqalik havola keladi → «Kirish» → admin panel (sessiya 12 soat).

Token va kalitlarni hech qachon kodga yozmang, faqat Cloudflare'ga. Lokal sinov: `.dev.vars.example` → `.dev.vars`, keyin `npm run dev`.

## AI agent

- Agent faqat AGENT.md va BILIM.md bo'yicha javob beradi. Ularni `/admin` da tahrirlang: saqlagach ~1 daqiqada kuchga kiradi, deploy kerak emas.
- «Oldingi holatga qaytarish»: oxirgi saqlashdan oldingi nusxa. «Fayldagi asl holiga qaytarish»: repodagi AGENT.md / BILIM.md.
- Har saqlashda Telegram'ga xabar keladi.
- Javob bera olmasa egasiga «❓» xabar, buyurtma bo'lsa «🔥 Yangi lid» keladi (`TELEGRAM_CHAT_ID` ga).
- Provayder: Claude (`claude-haiku-5-5`) yoki Gemini, admin paneldan almashtiriladi.

## Domen (.uz)

1. cctld.uz saytidagi akkreditlangan registratorlardan biri orqali domen oling.
2. Worker → Settings → Domains & Routes → Custom domain → domenni qo'shing va ko'rsatilgan DNS yozuvlarini registrator panelida kiriting. SSL avtomatik.

## Analitika (GA4)

- Admin → DebugView da hodisalarni tekshiring.
- `telegram_click` (parametr `placement`: header, hero, service, ariza, final, footer, mobile_bar) va `generate_lead` ni Admin → Events da **Key event** qilib belgilang.
- Meta Pixel va CAPI hozircha o'chirilgan. Keyin kerak bo'lsa qayta qo'shiladi.
