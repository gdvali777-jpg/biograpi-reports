# Biograpi Reports — ანგარიშგების პორტალი

შიდა პორტალი მიმართულებების მიხედვით: **გაყიდვები** (მზადაა), **მარკეტინგი** და **ფინანსები** (მზადდება).
მონაცემები მოდის Bitrix24-დან (crm.biograpi.ge). დიზაინი Biograpi Living-ის Brand Guideline-ს მიჰყვება.

```
GitHub Pages (საიტი, React)  ──►  Supabase (ავტორიზაცია · Postgres · Edge Functions)  ──►  Bitrix24 REST (webhook)
```

GitHub Pages მხოლოდ სტატიკურ ფაილებს ემსახურება. მოწვევა, პაროლები, უფლებები და Bitrix-ის webhook-ის საიდუმლოდ შენახვა Supabase-ზეა.
Supabase-ის დაკავშირებამდე საიტი **სადემონსტრაციო რეჟიმში** მუშაობს, გამოგონილი მონაცემებით.

## შესაძლებლობები

**როლები და წვდომა**
- ადმინისტრატორს ყველა მიმართულებაზე აქვს წვდომა და მართავს მომხმარებლებს.
- მომხმარებელი ხედავს მხოლოდ მისთვის მონიშნულ მიმართულებებს (გაყიდვები / მარკეტინგი / ფინანსები).
- მოწვევა იგზავნება ელ-ფოსტაზე. ბმულიდან მომხმარებელი თავად აყენებს პაროლს.
- ადმინისტრატორს ნებისმიერი მომხმარებლისთვის შეუძლია პაროლის დაყენება, მოწვევის ხელახლა გაგზავნა, გათიშვა და წაშლა.
- უფლებებს ბაზის დონეზე იცავს RLS. გაყიდვების მონაცემებს ვერ წაიკითხავს ის, ვისაც „გაყიდვები“ არ აქვს მინიჭებული.

**გაყიდვების მოდული**
- ფილტრები: პერიოდი (შექმნის თარიღით), პროექტი, პასუხისმგებელი, წყარო, არხი, ეტაპის ჯგუფი.
- მიმოხილვა: KPI-ები, კვირის დინამიკა, კონტრაქტები პროექტებით (პროექტის ბრენდის ფერით), წყაროები, პასუხისმგებლები.
- ფანელი: ლიდი → აქტიური → დაჯავშნილი → კონტრაქტი. ჭრილები: არხების ჯგუფი, წყარო, „რა არხით გაიგო“, პროექტი, პასუხისმგებელი (Excel-ის ანალიზის ლოგიკით).
- **Lead Time / Cycle Time** ითვლის მხოლოდ სამუშაო დროს (ორშ–პარ 10:00–18:00, თბილისი). ჩანს ეტაპების მიხედვით და ჭრილებში.
- გარიგებების ცხრილი: შექმნის თარიღი, ეტაპი, წყარო, არხი, პასუხისმგებელი, პროექტი, ბინის მონაცემები (ბლოკი, სართული, №, ფართი, ფასი 1 მ², ჯამი), კომენტარი. აქვს ძებნა და CSV ექსპორტი.
- გარიგების ბარათში ჩანს ეტაპების ისტორია, თითოეულ ეტაპზე გატარებული სამუშაო დრო და ბმული Bitrix24-ზე.

### განმარტებები
| მეტრიკა | საიდან | სადამდე |
|---|---|---|
| **Lead Time** | გარიგების შექმნა | კონტრაქტის ჯგუფში პირველი შესვლა (ან წაგების ეტაპი). ღიაა → დღემდე |
| **Cycle Time** | „აქტიური“ ჯგუფის ეტაპზე პირველი გადასვლა (იცვლება ადმინში) | იგივე დახურვა |
| **ეტაპზე დრო** | ეტაპზე შესვლა | შემდეგ ეტაპზე გადასვლა |

1 სამუშაო დღე = 8 საათი. შაბათ-კვირა და ადმინში დამატებული დასვენების დღეები არ ითვლება.
ეტაპების ჯგუფები (ლიდი / აქტიური / დაჯავშნილი / კონტრაქტი / წაგებული / მომლოდინე) ავტომატურად ივსება, ადმინში კი იცვლება.

---

## გაშვება — ერთჯერადი ნაბიჯები

### 1. Supabase პროექტი
1. [supabase.com](https://supabase.com) → New project (რეგიონი: **Frankfurt / eu-central-1**). ბაზის პაროლი შეინახე.
2. **Authentication → Sign In / Providers**: გამორთე **Allow new users to sign up** (წვდომა მხოლოდ მოწვევით).
3. **Authentication → URL Configuration**: *Site URL* = `https://reports.biograpi.ge`. *Redirect URLs*-ში დაამატე `https://reports.biograpi.ge/**` და `https://gdvali777-jpg.github.io/biograpi-reports/**`.
4. **Authentication → Emails → SMTP Settings**: ჩართე საკუთარი SMTP, მაგ. Microsoft 365: `smtp.office365.com`, პორტი `587`, `noreply@biograpi.ge`. Supabase-ის ჩაშენებული SMTP მოწვევას მხოლოდ გუნდის წევრებს უგზავნის.
5. **Authentication → Emails → Templates**: „Invite user“ და „Reset password“ შაბლონები შეგიძლია ქართულად შეცვალო (მზა ტექსტი იხ. `supabase/email-templates/`).

### 2. Bitrix24 webhook
crm.biograpi.ge → **Developer resources → Other → Inbound webhook**. უფლებები: **crm**, **user**. მიიღებ ასეთ მისამართს: `https://crm.biograpi.ge/rest/1/xxxxxxxx/`.
Webhook მხოლოდ კითხულობს მონაცემებს, CRM-ში არაფერს ცვლის.

### 3. GitHub → Settings → Secrets and variables → Actions
**Secrets**: `SUPABASE_ACCESS_TOKEN` ([ტოკენი](https://supabase.com/dashboard/account/tokens)), `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `BITRIX_WEBHOOK_URL`, `SYNC_SECRET` (ნებისმიერი გრძელი შემთხვევითი სტრიქონი).
**Variables**: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (Project Settings → API), `SITE_URL` = `https://reports.biograpi.ge`.

შემდეგ **Actions → „გამოქვეყნება (Supabase, შემდეგ საიტი)“ → Run workflow**. ჯერ აიტვირთება მიგრაციები, საიდუმლოებები და Edge ფუნქციები, წარმატების შემდეგ კი საიტი (`config.js`-ით). მხოლოდ ფრონტის ცვლილება საიტს Supabase-ის ნაბიჯის გარეშე აქვეყნებს.

### 4. პირველი შესვლა
Supabase → **Authentication → Users → Invite user** → შენი ელ-ფოსტა. **პირველი მომხმარებელი ავტომატურად ადმინისტრატორი ხდება.**
შემდეგ პორტალზე: **ადმინისტრირება → Bitrix24 სინქრონიზაცია** → „კავშირის შემოწმება“ → „სინქრონიზაცია ახლავე“ → ავტომატური სინქრონიზაცია (მაგ. ყოველ 15 წუთში).
**ველები** ჩანართზე გადაამოწმე, რომ „პროექტი“, „რა არხით გაიგო ინფორმაცია“, „ბინის №“ და სხვა ველები სწორად არის მიბმული.

### 5. დომენი — reports.biograpi.ge
1. **Cloudflare → biograpi.ge → DNS → Add record**: ტიპი `CNAME`, სახელი `reports`, მნიშვნელობა `gdvali777-jpg.github.io`, Proxy status: **DNS only** (ნაცრისფერი ღრუბელი).
2. **GitHub → Settings → Pages → Custom domain** → `reports.biograpi.ge` → Save. DNS-ის შემოწმებას რამდენიმე წუთი სჭირდება.
3. სერტიფიკატის გაცემის შემდეგ (≈15 წთ–1 სთ) ჩართე **Enforce HTTPS**. მის შემდეგ Cloudflare-ის Proxy შეგიძლია ჩართო (SSL/TLS რეჟიმი: *Full*).
4. რეკომენდებულია: **GitHub → შენი ანგარიშის Settings → Pages → Add a domain** → `biograpi.ge` → დაამატე Cloudflare-ში მოთხოვნილი TXT ჩანაწერი. ასე biograpi.ge-ის ქვედომენებს სხვა GitHub ანგარიში ვერ დაიკავებს.

დომენის შეცვლისას განაახლე Supabase-ის *Site URL / Redirect URLs* და `SITE_URL` ცვლადი.

---

## სტრუქტურა
```
src/                     React აპლიკაცია
  lib/worktime.ts        სამუშაო დროის გამოთვლა (+ ტესტები)
  lib/metrics.ts         Lead/Cycle Time, ფანელი, ეტაპები (+ ტესტები)
  lib/brand.ts           პროექტების ბრენდის ფერები, პროექტის სახელის ნორმალიზება
  pages/sales/           გაყიდვების მოდული
  pages/admin/           მომხმარებლები, Bitrix24, ეტაპები, ველები, სამუშაო დრო
supabase/migrations/     ბაზის სქემა + RLS
supabase/functions/      admin-users (მომხმარებლების მართვა), bitrix-sync (Bitrix24 → ბაზა)
public/brand/            ლოგოები (Brand Guideline-დან)
public/fonts/            (არასავალდებულო) Effra / PingGeL woff2 ფაილები
```

**ბრენდის შრიფტები.** Effra და PingGeL ლიცენზირებული შრიფტებია და რეპოში არ არის. თუ კომპიუტერზე დაყენებულია, ბრაუზერი მათ ავტომატურად გამოიყენებს. ყველასთვის რომ ჩანდეს, `public/fonts/`-ში ჩადე `Effra-Regular/Bold/XBold.woff2` და `PingGeL-Regular/Bold/Heavy.woff2`. მანამდე გამოიყენება Noto Sans Georgian / Rubik.

**ახალი მოდულის დამატება:** `src/lib/types.ts`-ში `MODULES`-ში `enabled: true`, `src/pages/<module>/` და მარშრუტი `App.tsx`-ში. მონაცემების ცხრილებს RLS-ით `has_module('<module>')` იცავს.

## ლოკალურად
```bash
npm install
npm run dev      # http://localhost:5173 — სადემონსტრაციო რეჟიმი
npm test
```
