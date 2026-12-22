# Blog policy text assembled on 2026-12-22, for approval

**Not approved and not published.** It starts from `blog-policy-approved-2026-12-22.md` and changes only what stopped being true with the writer's redesign (pull request #33), what the code contradicts, and the two sentences approved later that day. The owner approves this exact text, in both languages, before it goes into `apps/landing/messages` (workbook, case 11).

**Bold marks what differs from the text approved on 2026-12-22.** The marks are not part of the text. Everything else in a section is either live today or approved. `SignIn.notice` does not change: it is section 1.3 of the approved file.

## What changed, and why

| # | Where | The approved text | What the code does |
|---|---|---|---|
| 1 | accounts, session; measurement, cookie | A session of 7 days | The library pushes the 7 days forward, at most once a day, while the session is used (`updateAge`, Better Auth 1.7.31). The approved sentence read as a fixed end |
| 2 | accounts, invitation | The invitation kept the address, the name and the username | `createInviteRecord` stores the address and the role. The person writes their name on accepting and the username is derived from it (`bylines.ts`, `handle.ts`) |
| 3 | accounts, invitation | Nothing said who may accept | `acceptInviteRecord`: whoever holds the link, with any account |
| 4 | accounts, what a writer leaves | Drafts, versions and images | An editor's note on returning a post is kept in `post_revisions.note` and stays with the version |
| 5 | accounts, photos | Nothing | The sentence approved on 2026-12-22 in pull request #33. The English is new |
| 6 | accounts, profile | The profile "is public" | `getAuthorByHandle` answers only for someone with a published post, so it is public later than the text said |
| 7 | accounts, record of actions; purpose of the data | Nothing, beside "we don't use it for anything else" | `audit_events` keeps who submitted, published, returned, trashed or restored a post, withdrew a picture, invited, or changed a role. The person's id is set to null when the account is deleted (`actor_user_id`), and what is left holds internal ids that name nobody |
| 8 | accounts, trash | Nothing | The sentence approved on 2026-12-22 in pull request #33. The English is new |
| 9 | accounts, deletion | The invitation lost the address, the name and the username | New invitations hold only the address. The deletion still blanks a name or username an older one holds |
| 10 | accounts, deletion | Drafts and unpublished posts stay | They keep the author's profile with its username, which comes from the name the person wrote (`account-deletion.ts` puts the username in the place of the name when nothing public carries it) |

## Español

**`intro`**:

> Esta política explica qué datos recoge Ruta Opta en su sitio, en su formulario de contacto, en su lista de espera y en su blog, para qué los usamos y cómo puedes ejercer tus derechos.

**`effective`**: the same text as today with the day of publication as its date.

**`sections.controller`**: does not change.

**`sections.data`**, title "Qué datos pedimos":

> En el formulario del sitio pedimos tu nombre, tu correo electrónico y tu teléfono. También puedes contarnos de qué entidad u organización vienes, pero es opcional. Si marcas la casilla de novedades y confirmas tu correo, tu nombre, tu correo, tu teléfono y, si la escribiste, tu entidad entran a nuestra lista de novedades, y si llegaste desde uno de nuestros enlaces, como el de Instagram, anotamos cuál fue.
>
> Tu nombre, correo, teléfono y entidad llegan por correo a nuestro equipo. Los conservamos mientras sigamos en contacto contigo sobre tu participación o colaboración, y los borramos si nos lo pides. Los de la lista de novedades los conservamos hasta que te des de baja; después los guardamos solo para no volver a escribirte.
>
> Este formulario es para mayores de 18 años. Si quieres que un menor participe, escríbenos tú, como madre, padre o representante.
>
> Para proteger el formulario contra abusos, guardamos códigos creados a partir de tu correo y de tu dirección IP, con la fecha del intento. Solo sirven para limitar cuántas veces se puede intentar. No guardamos la dirección IP, y tu correo no se puede leer a partir de esos códigos. Por ahora no se borran automáticamente.
>
> Para proteger la entrada al blog contra abusos guardamos tu dirección IP y la hora de tus intentos de entrar. Solo sirve para limitar cuántas veces se puede intentar. Se borra sola con los intentos siguientes, normalmente en minutos, aunque en días de poco movimiento puede quedar guardada más tiempo.

**`sections.purpose`**, title "Para qué los usamos":

> Usamos tu nombre, tu correo y tu teléfono para responderte y hablar contigo, por correo, llamada o WhatsApp, sobre cómo participar o colaborar con Ruta Opta. Si marcas la casilla de novedades, usamos tu nombre y tu correo también para enviarte novedades de Ruta Opta y avisarte cuando abramos. En esa lista tu teléfono y tu entidad sirven solo para saber quién se inscribió y hablar contigo sobre tu participación o colaboración: las novedades te llegan por correo. El dato del enlace por el que llegaste lo usamos solo para contar cuántas personas se inscriben desde cada uno. No usamos estos datos para otra cosa. Si creas una cuenta en el blog, usamos tus datos como explica la sección «Tu cuenta en el blog».

**`sections.accounts`**, title "Tu cuenta en el blog":

> Para apoyar entradas del blog o para escribir en él necesitas una cuenta. La creas entrando con tu cuenta de Google. Las cuentas son solo para mayores de 18 años.
>
> De tu cuenta guardamos tu correo, tu nombre, el identificador que Google le da a tu cuenta y el papel que tienes en el blog. No guardamos tu foto de Google ni los permisos de acceso que Google nos entrega al entrar. Para saber que eres tú guardamos una sesión que dura 7 días**, se renueva mientras la usas** y no guarda tu dirección IP ni los datos de tu navegador. Si apoyas una entrada, guardamos cuál. El blog muestra cuántos apoyos tiene cada entrada, no quién la apoyó.
>
> Para escribir en el blog te invitamos primero. En la invitación guardamos tu correo y **el papel que tendrás**, y su enlace sirve durante 7 días. **Puede aceptarla quien tenga el enlace, con la cuenta de Google que prefiera. Al aceptarla escribes el nombre con el que vas a firmar, y de ese nombre sale tu nombre de usuario.** Si escribes, guardamos también tus borradores, sus versiones anteriores**, las notas que te dejan los editores** y las imágenes que subes. A cada imagen le quitamos los datos que guarda la cámara, como el lugar y la fecha, y la imagen queda privada hasta que un editor publica una entrada que la muestra. **Antes de publicar una foto, el equipo comprueba por fuera del blog que tiene la autorización de las personas que aparecen y, si son menores, la de su madre, padre o representante.** Tu perfil de autor, con tu nombre y tu nombre de usuario, es público **desde que se publica una entrada tuya**. Cuando una entrada se publica, creamos una imagen para compartirla en redes con el título, el nombre de quien la firma y la imagen principal de la entrada, si tiene una. **También queda un registro de lo que cada persona del equipo hace con las entradas, las imágenes y las invitaciones. Si borras tu cuenta, ese registro deja de decir quién eras.**
>
> **Cuando alguien del equipo borra una entrada, la guardamos 30 días por si hay que recuperarla. Después eliminamos la entrada, sus versiones y las fotos que ninguna otra entrada use. Las copias de seguridad pueden conservarlas hasta 35 días más.**
>
> Usamos estos datos para que puedas entrar, para mostrar quién escribió cada entrada, **para saber quién hizo cada cambio,** para que puedas participar y para proteger la entrada al blog contra abusos. No los usamos para nada más, no los vendemos y no te enviamos novedades si no te inscribes aparte.
>
> Puedes borrar tu cuenta cuando quieras desde la página de tu cuenta. En ese momento borramos tu correo, tu nombre, tus sesiones, tus apoyos y las imágenes que subiste y que no aparecen en ninguna entrada publicada, y la invitación que te enviamos pierde tu **correo**. Las entradas que escribiste y están publicadas siguen firmadas con el nombre que tenían, sin relación con tu cuenta, igual que las imágenes que muestran. Tus borradores y tus entradas sin publicar no se borran con la cuenta **y siguen unidos a tu nombre de usuario**. Si quieres que los borremos, o que quitemos tu nombre de lo publicado, escríbenos a privacidad@rutaopta.org. Las copias de seguridad del blog se borran en máximo 35 días.

**`sections.measurement`**, title "Cómo medimos las visitas":

> Usamos Plausible Analytics para saber cuántas personas visitan el sitio, desde dónde llegan y qué botones usan. La medición no usa cookies ni guarda nada en tu celular o computador. Registra la página que abres, el sitio o enlace desde el que llegaste, los botones y enlaces de contacto o inscripción que tocas, cuánto tiempo estás y hasta dónde bajas en la página, el tipo de dispositivo, el sistema y el navegador, y tu país, región y ciudad aproximados. Para no contarte dos veces el mismo día, crea un código con tu dirección IP y los datos de tu navegador. El código cambia cada día y la dirección IP no se guarda. No le enviamos tu nombre, tu correo ni lo que escribes en el formulario.
>
> Aparte de la medición, el sitio usa cookies solo para lo que tú le pides. Una recuerda el idioma en que lo estás viendo; es temporal y solo guarda «es» o «en». Si entras al blog, otra mantiene tu sesión abierta durante 7 días **y se renueva mientras la usas**, y mientras entras con Google una más dura 5 minutos para terminar el proceso. Ninguna se usa para medir. En la ventana para entrar y en la página de invitación, Cloudflare Turnstile revisa que no seas un robot y puede guardar en tu navegador datos propios para esa revisión.

**`sections.contact`**: does not change.

**`sections.processor`**, title "Quién nos ayuda":

> Guardamos la lista de novedades y enviamos los boletines con Zoho Campaigns, y los correos de confirmación y los avisos de nuevos contactos con Zoho CPaaS, ambos de Zoho Corporation. Esos avisos llegan al buzón de nuestro equipo, que administra nuestro proveedor de correo. El sitio está alojado en Netlify. Los datos de las visitas pasan por Netlify y los procesa Plausible Insights OÜ, una empresa de Estonia que los guarda en servidores de la Unión Europea. Para el blog usamos además a Neon, de Databricks, Inc., en Estados Unidos, que guarda la base de datos del blog en servidores de Ohio, Estados Unidos; a Google LLC, en Estados Unidos, para que entres con tu cuenta de Google; y a Cloudflare, Inc., en Estados Unidos, para revisar que quien entra no es un robot, guardar las imágenes del blog y las copias cifradas de sus datos, y quitar de su red las imágenes que borramos. Cloudflare trata los datos de esa revisión según su adenda de privacidad de Turnstile. El blog también está alojado en Netlify. Estos proveedores pueden guardar datos en servidores fuera de Colombia.

**`sections.rights`**, title "Tus derechos":

> Puedes conocer, actualizar y corregir tus datos, pedir que los eliminemos y retirar tu autorización. También puedes pedir una prueba de la autorización que nos diste, preguntar qué uso les hemos dado y consultarlos gratis. Para dejar de recibir nuestras novedades, usa el enlace para darte de baja que traen esos correos. Para que dejemos de contactarte por correo, teléfono o WhatsApp, escríbenos a privacidad@rutaopta.org. Si tienes una cuenta en el blog, puedes borrarla tú mismo desde la página de tu cuenta.

**`sections.requests`**: does not change.

## English

**`intro`**:

> This policy explains what data Ruta Opta collects on its website, in its contact form, in its waitlist and on its blog, what we use it for and how you can exercise your rights.

**`effective`**: the same text as today with the day of publication as its date.

**`sections.controller`**: does not change.

**`sections.data`**, title "What data we ask for":

> In the form on the site we ask for your name, your email address and your phone number. You can also tell us which entity or organization you come from, but that is optional. If you tick the news box and confirm your email address, your name, email address, phone number and, if you wrote it, your entity go into our news list, and if you came through one of our links, such as the one on Instagram, we also note which one.
>
> Your name, email address, phone number and entity reach our team by email. We keep them while we stay in touch with you about your participation or collaboration, and we delete them if you ask us to. The ones on the news list we keep until you unsubscribe; after that we keep them only so we never email you again.
>
> This form is for people over 18. If you want a minor to take part, write to us yourself, as a mother, father or representative.
>
> To protect the form from abuse, we keep codes made from your email address and your IP address, with the date of the attempt. They are only used to limit how many attempts can be made. We don't store your IP address, and your email address can't be read from those codes. For now they are not deleted automatically.
>
> To protect sign-in to the blog from abuse, we keep your IP address and the time of your sign-in attempts. It is only used to limit how many attempts can be made. It is deleted on its own as later attempts come in, usually within minutes, although on quiet days it may stay stored for longer.

**`sections.purpose`**, title "What we use it for":

> We use your name, email address and phone number to reply to you and talk with you, by email, phone call or WhatsApp, about how to take part or collaborate with Ruta Opta. If you tick the news box, we also use your name and email address to send you news from Ruta Opta and let you know when we open. On that list your phone number and entity are only used to know who signed up and to talk with you about taking part or collaborating: the news reaches you by email. We use the link you came through only to count how many people sign up from each one. We don't use this data for anything else. If you create an account on the blog, we use your data as the section "Your account on the blog" explains.

**`sections.accounts`**, title "Your account on the blog":

> To support posts on the blog or to write for it, you need an account. You create it by signing in with your Google account. Accounts are only for people aged 18 or over.
>
> For your account we keep your email address, your name, the identifier Google gives your account and the role you have on the blog. We don't keep your Google picture or the access permissions Google gives us when you sign in. To know it's you, we keep a session that lasts 7 days**, is renewed while you use it** and does not store your IP address or your browser details. If you support a post, we keep which one. The blog shows how many supports each post has, not who gave them.
>
> To write for the blog, you are invited first. In the invitation we keep your email address and **the role you will have**, and its link works for 7 days. **Whoever has the link can accept it, with the Google account they prefer. When you accept it you write the name you will sign with, and your username comes from that name.** If you write, we also keep your drafts, their earlier versions**, the notes the editors leave you** and the images you upload. We remove from each image the data the camera stores, such as the place and the date, and the image stays private until an editor publishes a post that shows it. **Before publishing a photo, the team checks outside the blog that it has the authorization of the people who appear in it and, if they are minors, the authorization of their mother, father or representative.** Your author profile, with your name and username, is public **from the moment a post of yours is published**. When a post is published, we create an image for sharing it on social media with the title, the name of whoever signs it and the post's main image, if it has one. **We also keep a record of what each person on the team does with posts, images and invitations. If you delete your account, that record no longer says who you were.**
>
> **When someone on the team deletes a post, we keep it for 30 days in case it has to be recovered. After that we delete the post, its versions and the photos no other post uses. Backup copies may keep them for up to 35 more days.**
>
> We use this data so you can sign in, to show who wrote each post, **to know who made each change,** so you can take part, and to protect sign-in to the blog from abuse. We don't use it for anything else, we don't sell it, and we don't send you news unless you sign up for it separately.
>
> You can delete your account whenever you want from your account page. When you do, we delete your email address, your name, your sessions, your supports and the images you uploaded that don't appear in any published post, and the invitation we sent you loses your **email address**. The posts you wrote that are published stay signed with the name they had, with no link to your account, and so do the images they show. Your drafts and unpublished posts are not deleted with your account **and stay linked to your username**. If you want us to delete them, or to remove your name from what was published, write to us at privacy@rutaopta.org. The blog's backup copies are deleted within 35 days at most.

**`sections.measurement`**, title "How we measure visits":

> We use Plausible Analytics to know how many people visit the site, where they come from and which buttons they use. The measurement uses no cookies and stores nothing on your phone or computer. It records the page you open, the site or link you came from, the contact and sign-up buttons and links you tap, how long you stay and how far you scroll, your device type, system and browser, and your approximate country, region and city. So that it doesn't count you twice on the same day, it creates a code from your IP address and browser details. The code changes every day and your IP address is not stored. We don't send it your name, your email or anything you type in the form.
>
> Apart from measurement, the site uses cookies only for what you ask it to do. One remembers the language you are reading it in; it is temporary and holds only "es" or "en". If you sign in to the blog, another keeps your session open for 7 days **and is renewed while you use it**, and while you sign in with Google one more lasts 5 minutes to finish the process. None of them is used for measurement. On the sign-in window and the invitation page, Cloudflare Turnstile checks that you are not a robot and may store data of its own in your browser for that check.

**`sections.contact`**: does not change.

**`sections.processor`**, title "Who helps us":

> We keep the news list and send newsletters with Zoho Campaigns, and confirmation emails and new-contact notices with Zoho CPaaS, both from Zoho Corporation. Those notices arrive in our team's mailbox, which is managed by our email provider. The site is hosted on Netlify. Visit data passes through Netlify and is processed by Plausible Insights OÜ, a company in Estonia that stores it on servers in the European Union. For the blog we also use Neon, from Databricks, Inc., in the United States, which keeps the blog's database on servers in Ohio, United States; Google LLC, in the United States, so you can sign in with your Google account; and Cloudflare, Inc., in the United States, to check that whoever signs in is not a robot, to store the blog's images and the encrypted copies of its data, and to remove from its network the images we delete. Cloudflare handles the data from that check under its Turnstile privacy addendum. The blog is also hosted on Netlify. These providers may store data on servers outside Colombia.

**`sections.rights`**, title "Your rights":

> You can see, update and correct your data, ask us to delete it and withdraw your authorization. You can also ask for proof of the authorization you gave us, ask what we have used your data for and access it free of charge. To stop receiving our news, use the unsubscribe link in those emails. To have us stop contacting you by email, phone or WhatsApp, write to us at privacy@rutaopta.org. If you have an account on the blog, you can delete it yourself from your account page.

**`sections.requests`**: does not change.

## Checked against the code and left as approved

Read on 2026-12-22 on `main` at b6013a4 and in the installed Better Auth 1.7.31.

- **What an account keeps:** the address, the name, Google's account id and the role. No picture, no Google token, no IP address and no browser details in the session (`shared/auth/server.ts`, hooks).
- **Sign-in attempts:** the IP address, the path and the time, in `auth_rate_limits`; the rows go when later attempts come in, with no timer.
- **Cookies:** the session and, for 5 minutes, Google's `state`. The blog sets no other one, measures nothing and loads Turnstile only on the sign-in sheet or page and the invitation page. What Turnstile stores in a real browser is still unverified (`blog-cookies-and-storage`).
- **Supports:** which post, public only as a count, deleted with the account.
- **Images:** the camera's data goes when they are processed; private until a published post shows them; on deleting the account, the ones no published post shows are erased.
- **Versions:** the text a conflict refuses is kept as a version too (`conflict`), so "their earlier versions" covers it, and the trash deletes it with the post.
- **Trash:** 30 days, then the post, its versions and its unshared pictures, by the scheduled route. **It runs only while `MEDIA_CLEANUP_TOKEN` is set in Netlify**, so the sentence is true only then. The address of the post stays taken. A photo uploaded and taken off before the post was ever saved with it belongs to no post, so the trash does not reach it: it stays private under `staged/` (decision 4), and goes when its uploader deletes the account.
- **Published posts after a deletion:** they keep the byline, unlinked from the account.
- **"If you want us to delete them, or to remove your name":** nothing in the app does it. A person does it by hand, on request.
- **"35 days":** the lifecycle rule of the backups bucket. No backup is made until its secrets exist in GitHub, and a restore point made by hand in Neon is a copy too: it must not outlive the 35 days (`docs/runbooks/blog-launch-day.md`).
- **Ohio:** the runbook's region. Read it in Neon's console before publishing.

## Decisions apart from the text

The owner has not approved these. Each one is a yes or a no, and the text above does not assume any of them.

1. **The measurement wording for the links to the blog.** Pull request #30 records taps on the landing's links to the blog, and the policy names only the contact and sign-up buttons. Yes: in `sections.measurement` "los botones y enlaces de contacto o inscripción que tocas" becomes «los botones y enlaces de contacto, inscripción o hacia el blog que tocas», and "the contact and sign-up buttons and links you tap" becomes "the contact, sign-up and blog buttons and links you tap". No: the events on those links leave #30 before it merges. Recommendation: yes.
2. **Who keeps the authorizations of the people in photos.** Proposal: the blog's administrator keeps them, outside the blog. A minor appears only with the authorization of their guardian and with nothing that identifies them (name, school, address). Recommendation: yes; change 5 promises this check, so somebody has to do it from the first photo.
3. **Withdrawing a photo when somebody asks:** within 48 business hours (`blog-media-withdrawal`). Recommendation: yes.
4. **The private images of abandoned drafts** (`staged/`) do not expire for now, and the owner reviews that every 6 months (`blog-staged-expiry`). Recommendation: yes.

Counsel's question about invitations nobody accepts stays open (question 12, `blog-invitation-addresses`): the address stays after the link stops working, and the text promises no term.

## When it is approved

`tests/privacy-measurement.test.mjs` pins the section keys and their order, the data section as four paragraphs and the cookie paragraph: they move with the text. The version needs its entry and its own actions in the register, with `substantial: true` (new data, new providers, new cookies). First record that `2026-12-17-2-draft` is published: its text was live on www.rutaopta.org on 2026-12-22 and the register still says it is not.
