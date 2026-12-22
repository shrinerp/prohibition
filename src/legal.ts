// Static legal pages served directly from the Worker (no JS required) so
// carrier/compliance reviewers and crawlers can read them without running the SPA.

const legalShell = (title: string, canonical: string, body: string) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Prohibitioner</title>
  <link rel="canonical" href="https://game.prohibitioner.com${canonical}" />
  <meta name="theme-color" content="#1a0f00" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background-color: #0c0a09;
      color: #d6d3d1;
      font-family: Georgia, 'Times New Roman', serif;
      line-height: 1.7;
    }
    main { max-width: 720px; margin: 0 auto; padding: 48px 24px 96px; }
    h1 { color: #fbbf24; font-size: 28px; margin-bottom: 4px; }
    h2 { color: #fbbf24; font-size: 19px; margin-top: 36px; }
    a { color: #fbbf24; }
    .updated { color: #78716c; font-size: 14px; margin-bottom: 32px; }
    ul { padding-left: 22px; }
    li { margin-bottom: 6px; }
    .footer-nav { margin-top: 56px; padding-top: 20px; border-top: 1px solid #292524; font-size: 14px; color: #78716c; }
    .footer-nav a { margin-right: 16px; }
  </style>
</head>
<body>
  <main>
    ${body}
    <div class="footer-nav">
      <a href="/">Home</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/sms-terms">SMS Terms</a>
    </div>
  </main>
</body>
</html>`

export const privacyHtml = legalShell('Privacy Policy', '/privacy', `
    <h1>Privacy Policy</h1>
    <p class="updated">Prohibitioner &middot; Last updated: September 4, 2026</p>

    <p>Prohibitioner ("we," "us," or "our") is a turn-based multiplayer strategy game operated by
    Senders LLC and available at <a href="https://prohibitioner.com">prohibitioner.com</a>. This
    Privacy Policy explains what information we collect, how we use it, and the choices you have.</p>

    <h2>Information We Collect</h2>
    <ul>
      <li><strong>Account information:</strong> your email address, a password (stored only as a
      salted bcrypt hash — we never store your plain-text password), and your date of birth, which
      we use solely to verify that you are 21 years of age or older.</li>
      <li><strong>Profile and gameplay data:</strong> your display name and in-game activity such as
      turns taken, game results, and leaderboard entries.</li>
      <li><strong>Phone number (optional):</strong> if you opt in to SMS notifications, we collect
      the mobile phone number you provide.</li>
      <li><strong>Notification preferences:</strong> your email marketing opt-in choice and, if you
      enable them, a web push subscription for your browser or device.</li>
      <li><strong>Session data:</strong> a session cookie used to keep you signed in.</li>
    </ul>

    <h2>How We Use Your Information</h2>
    <ul>
      <li>To create and manage your account and verify you meet our 21+ age requirement.</li>
      <li>To operate the game — tracking turns, game state, and results.</li>
      <li>To send transactional notifications (for example, "it's your turn") by email, web push,
      or SMS, according to the notification channels you have enabled.</li>
      <li>To send occasional marketing email only if you have opted in; you can opt out at any time.</li>
      <li>To maintain the security and integrity of the service.</li>
    </ul>

    <h2>SMS and Mobile Information</h2>
    <p>No mobile information will be shared with third parties or affiliates for marketing or
    promotional purposes. Text messaging originator opt-in data and consent will not be shared with
    any third parties, except as necessary for service providers acting on our behalf to deliver
    the messages you have requested. See our <a href="/sms-terms">SMS Terms &amp; Conditions</a>
    for details on our text messaging program.</p>

    <h2>How We Share Information</h2>
    <p>We do not sell your personal information. We share it only with service providers who help
    us run Prohibitioner:</p>
    <ul>
      <li><strong>Cloudflare</strong> — hosting, database, and content delivery.</li>
      <li><strong>Email delivery providers</strong> — to send the transactional and (if opted-in)
      marketing emails described above.</li>
      <li><strong>SMS delivery providers</strong> — to send text messages you have opted in to receive.</li>
    </ul>
    <p>We may also disclose information if required by law or to protect the rights, safety, or
    property of our users or the service.</p>

    <h2>Cookies</h2>
    <p>We use a single first-party session cookie to keep you signed in. It expires after 30 days
    or when you log out. We do not use advertising or third-party tracking cookies.</p>

    <h2>Data Retention</h2>
    <p>We retain your account information for as long as your account is active. Gameplay records
    and leaderboard entries may be retained after a game ends. You may request deletion of your
    account and associated personal data at any time (see "Your Choices" below).</p>

    <h2>Your Choices</h2>
    <ul>
      <li><strong>Email marketing:</strong> opt out via the unsubscribe link in any marketing email
      or by contacting us.</li>
      <li><strong>SMS:</strong> reply <strong>STOP</strong> to any text message to opt out at any time.</li>
      <li><strong>Web push:</strong> disable notifications in your browser or device settings.</li>
      <li><strong>Access or deletion:</strong> email us at
      <a href="mailto:admin@prohibitioner.com">admin@prohibitioner.com</a> to request a copy of
      your data or deletion of your account.</li>
    </ul>

    <h2>Age Requirement</h2>
    <p>Prohibitioner is intended for adults aged 21 and over. We do not knowingly collect personal
    information from anyone under 21. If we learn that we have collected information from someone
    under 21, we will delete it.</p>

    <h2>Security</h2>
    <p>We use industry-standard measures to protect your information, including hashed passwords,
    encrypted connections (HTTPS), and access controls. No method of transmission or storage is
    100% secure, but we work to protect your data using reasonable safeguards.</p>

    <h2>Changes to This Policy</h2>
    <p>We may update this Privacy Policy from time to time. Changes will be posted on this page
    with an updated "Last updated" date.</p>

    <h2>Contact Us</h2>
    <p>Questions about this policy or your data? Contact Senders LLC at
    <a href="mailto:admin@prohibitioner.com">admin@prohibitioner.com</a>.</p>
`)

export const smsTermsHtml = legalShell('SMS Terms & Conditions', '/sms-terms', `
    <h1>SMS Terms &amp; Conditions</h1>
    <p class="updated">Prohibitioner &middot; Last updated: September 4, 2026</p>

    <h2>Program Description</h2>
    <p>Prohibitioner, operated by Senders LLC, offers an optional SMS notification program. When
    you opt in, we send text messages related to your account and gameplay — for example, alerts
    that it is your turn in a game, game invitations, and important account notices.</p>

    <h2>Opt-In</h2>
    <p>You will only receive text messages from Prohibitioner if you have expressly opted in by
    providing your mobile phone number and enabling SMS notifications in your account settings.
    Consent to receive text messages is not a condition of using the game.</p>

    <h2>Message Frequency</h2>
    <p>Message frequency varies based on your gameplay activity and notification settings. In a
    typical active game you may receive one message per turn cycle.</p>

    <h2>Message and Data Rates</h2>
    <p>Message and data rates may apply. Charges are billed by your mobile carrier according to
    your mobile plan.</p>

    <h2>Opt-Out</h2>
    <p>You can cancel the SMS service at any time by replying <strong>STOP</strong> to any message.
    After you send STOP, we will send you a final message confirming you have been unsubscribed,
    and you will receive no further SMS messages from us. You can also disable SMS notifications
    in your account settings. To rejoin, opt in again through your account settings.</p>

    <h2>Help</h2>
    <p>If you are experiencing issues with the messaging program, reply <strong>HELP</strong> to
    any message or contact us directly at
    <a href="mailto:admin@prohibitioner.com">admin@prohibitioner.com</a>.</p>

    <h2>Carrier Liability</h2>
    <p>Carriers are not liable for delayed or undelivered messages.</p>

    <h2>Privacy</h2>
    <p>Your mobile number and opt-in data will not be shared with third parties or affiliates for
    marketing or promotional purposes. For a full description of how we handle your information,
    see our <a href="/privacy">Privacy Policy</a>.</p>

    <h2>Contact</h2>
    <p>Senders LLC &middot; <a href="mailto:admin@prohibitioner.com">admin@prohibitioner.com</a>
    &middot; <a href="https://prohibitioner.com">prohibitioner.com</a></p>
`)
