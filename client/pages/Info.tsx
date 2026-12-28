import { Check } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { BRAND } from '../../shared/brand';
import { DEFAULT_COMMISSION_BPS, commissionOn, pct, rwf } from '../../shared/domain';
import { api, useAction } from '../lib/api';
import { type Session, useSession } from '../lib/session';
import { Button, Empty, Field, FormError, Input, Note, Pic, btn } from '../ui/index';
const FAQ: [string, string, [string, string][]][] = [
  [
    'Making a registry',
    'make',
    [
      [
        'What does it cost?',
        'Nothing. Creating and sharing a registry is free, and guests pay the shop’s price with no fee added by us. Shops pay us a commission. We don’t charge anything on goals at the moment.',
      ],
      [
        'What’s the difference between a gift and a goal?',
        'A gift is something a shop delivers, like a fridge or a cot. A goal is money towards something a shop can’t deliver, like a flight, tuition or tools for a business. You can have both on one registry, and we keep the money for each apart.',
      ],
      [
        'Can I ask for something your shops don’t have?',
        'Yes, anything you can describe. Add a photo, say what it is, roughly what it costs if you know, and where to find it. Or paste a link from any website and we’ll read what we can.',
      ],
      [
        'How do guests give me something that isn’t from your shops?',
        'Either one person buys it: they reserve it so nobody else does, get it wherever you’ve said, and bring it to you. Or, if you allow it, several people chip in here. When the price is covered you tell us who sells it, we check and pay them, and you collect it. We don’t order or deliver these gifts.',
      ],
      [
        'Can each registry have its own photo?',
        'Yes. Upload a cover for each one, move and zoom it until it looks right, or pick one of our pictures. Your profile photo is separate and never replaces a cover.',
      ],
      [
        'Who can see my registry?',
        'You choose. Public registries can be found by name. Link-only ones open for anyone you send the link to. Private ones need a code as well. A single goal can also be kept off the registry and shared by its own link.',
      ],
      [
        'Where do gifts go?',
        'To the address in your settings. We show it only to a shop that has a paid order for you, and never to guests.',
      ],
    ],
  ],
  [
    'Giving together',
    'group',
    [
      [
        'How does it work?',
        'Any gift from a shop on Impano can be given whole or in part, whether it costs 9,000 RWF or 900,000. So can any goal, and gifts the owner added themselves if they’ve allowed it. Give what you like, from 500 RWF. If you can’t choose, many registries let you give any amount and leave the choice to the owner. The registry shows the total raised and how much is left. When a gift’s full price is covered, we check the shop has it in stock and send them the order.',
      ],
      [
        'Does fully funded mean it’s been bought?',
        'Not quite. It means the money is there. The shop then confirms the order, or for a goal we pay whoever is owed. You can follow each step on your receipt.',
      ],
      [
        'Why can’t I give part of some gifts?',
        'The owner can ask for a particular gift to come whole. And some gifts are bought by a guest directly, either because the owner prefers it or because nobody knows the price yet.',
      ],
      [
        'What if the total isn’t reached?',
        'You’re refunded. A gift that’s still short 30 days after the event is refunded to everyone who gave. If there’s no event date, that’s 90 days after the first person gave. You see the date before you pay and on your receipt. Until then the owner can pay the last part, or remove the gift.',
      ],
      [
        'Does the price change while we’re collecting?',
        'No. The price is fixed when the first person contributes. The owner of a goal can raise its target, and everyone who gave is told.',
      ],
    ],
  ],
  [
    'Goals',
    'goals',
    [
      [
        'How is the money used?',
        'The owner tells us who should be paid, such as an airline, a school or a supplier, and sends an invoice or booking number. We check it and pay them directly.',
      ],
      [
        'Can the owner take the money as cash?',
        'No. Money given for a gift pays the shop. Money given for a goal pays the named person or company. Otherwise it goes back to the people who gave it.',
      ],
      [
        'Can an owner change what a goal is for?',
        'Not once someone has given. They’d have to add a new goal, and moving money to it follows each giver’s choice.',
      ],
      [
        'What happens when a goal reaches its target?',
        'It stops taking money. The owner is told, everyone who gave sees it on their receipt, and the owner can ask us to make the payment.',
      ],
      [
        'What if the deadline passes first?',
        'Giving stops. The owner can move the date, use what’s there, put it towards something else or refund it. Nothing happens by itself, and you can see where your money is throughout.',
      ],
    ],
  ],
  [
    'If plans change',
    'plans',
    [
      [
        'Can my money go to something else?',
        'Only if you allow it. Unless you change it when you pay, we ask you first or refund you. You can also choose to let them use it for another gift or goal on the same registry.',
      ],
      [
        'What if I gave an amount without choosing a gift?',
        'The owner puts it towards anything on their list, and your receipt shows what. It isn’t paid out as cash. Whatever they haven’t used 30 days after the event, or 90 days after you gave if there’s no date, is refunded to you.',
      ],
      [
        'What if I said it’s only for one thing?',
        'Then the owner has to ask you. You can agree, say no, or take a refund. If you don’t answer within 14 days, nothing moves.',
      ],
      [
        'How will I know?',
        'Every move and question appears on your receipt, with the reason. If you gave us a phone number, we also message you when your money moves or someone needs your answer.',
      ],
      [
        'What if a gift sells out?',
        'Money that was only for that gift is refunded. Flexible money waits up to 30 days for the owner to choose something else, and is refunded if they don’t.',
      ],
      [
        'Can the owner see my answer?',
        'They see that you agreed, declined or asked for a refund. If you gave anonymously, your name stays hidden.',
      ],
    ],
  ],
  [
    'Paying and refunds',
    'refunds',
    [
      [
        'How do I know who is behind a registry?',
        'Most show the name of the person who made them. It’s the name on their account, and we don’t check identity. If a link surprises you, ask them another way before you give.',
      ],
      [
        'Do I need an account to give?',
        'No. After paying you get a private receipt page. Keep the link and you can follow the gift from there. It’s also kept under Gifts you’ve given on the phone or computer you used.',
      ],
      [
        'When am I refunded?',
        'If the shop can’t supply the gift, if a shared gift isn’t covered in time, if the owner removes a gift or goal, or if your payment arrives after someone else has completed it. The exception is money you said could go to something else. Refunds go back the way you paid.',
      ],
      [
        'I started paying and stopped. What now?',
        'Nothing was charged. Open the registry again on the same phone and choose “Continue to payment” or “Cancel, or start again”. If you do nothing, we let the gift go after 15 minutes.',
      ],
      [
        'I said I’d buy a gift, but I can’t',
        'Open “Gifts you’ve given” on the same phone, choose the gift and tap “I can’t get it after all”. The owner can also put it back on the list.',
      ],
      [
        'I can’t sign in to my account',
        'Choose “Can’t sign in?” on the sign-in page. A person on our team sends a link to the phone number or email on your account.',
      ],
      [
        'Can I give anonymously?',
        'Yes. Your name is hidden from other guests and from the person receiving the gift. We keep it in case you need help.',
      ],
      [
        'Has Impano checked the gifts people add themselves?',
        'No. We check our own shops, but not other websites or sellers a registry owner names. If you’re buying one of those yourself, look before you pay. If you chip in through us, we check who’s being paid before any money leaves.',
      ],
      [
        'Something’s wrong with an order',
        'Open your receipt and choose “Something’s wrong”. Registry owners can use “Get help” under More, then Orders.',
      ],
    ],
  ],
];
export function Help() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <>
      <div className="wrap mid page">
        <h1>How it works</h1>
        <p className="lead" style={{ marginTop: 14 }}>
          You choose gifts and goals, your guests give towards them, and the money goes where it was meant to.
          Here are the details people ask about.
        </p>
        {FAQ.map(([t, id, qs]) => (
          <section key={id} id={id} className="faq" style={{ marginTop: 50 }}>
            <h2 style={{ marginBottom: 10 }}>{t}</h2>
            {qs.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
        ))}
      </div>
      <section className="last">
        <div className="wrap">
          <h2>Ready to make your list?</h2>
          <Link className={btn()} to="/create">
            Create a registry
          </Link>
        </div>
      </section>
    </>
  );
}
export function Sell() {
  const { session, set: setSession } = useSession(),
    nav = useNavigate(),
    a = useAction(),
    [f, set] = useState({ business: '', location: '', tagline: '', name: '', login: '', password: '' }),
    up = (k: keyof typeof f) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value });
  const go = (e: FormEvent) => {
      e.preventDefault();
      void a.run(async () => {
        setSession(await api<Session>('/auth/retailer-application', f));
        nav('/retailer');
      });
    },
    eg = 500000,
    c = commissionOn(eg, DEFAULT_COMMISSION_BPS);
  return (
    <>
      <section className="shops">
        <div className="wrap split band">
          <div className="stack">
            <h1 style={{ color: 'var(--leaf-2)' }}>Sell to a whole guest list</h1>
            <p className="lead" style={{ color: 'inherit' }}>
              One wedding registry is seen by everyone invited. When your product is on it, guests arrive
              ready to buy, and larger items sell because people pay for them together.
            </p>
            <p>
              <a className={btn('leaf')} href="#apply">
                Apply to sell
              </a>
            </p>
          </div>
          <Pic src="/img/s/shelf.jpg" alt="Shelves of homeware" />
        </div>
      </section>
      <div className="wrap band split" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gap: 26 }}>
          <h2>What you can expect</h2>
          <ul className="ticks">
            {[
              'Orders reach you only once they’re paid in full',
              'You confirm stock before anything is final',
              'Upload your products from a spreadsheet, or add them one at a time',
              'See what’s on registries but not yet bought, so you can stock it',
              'Update each order as you send it, and guests stay informed',
            ].map((t) => (
              <li key={t}>
                <Check size={19} />
                {t}
              </li>
            ))}
          </ul>
          <div className="panel">
            <h2>What it costs</h2>
            <p>
              Listing is free. We propose a commission of {pct(DEFAULT_COMMISSION_BPS)} on delivered orders,
              to be agreed with each shop.
            </p>
            <dl className="ledger" style={{ marginTop: 14 }}>
              <div>
                <dt>A guest buys a gift</dt>
                <dd>{rwf(eg)}</dd>
              </div>
              <div>
                <dt>Commission at {pct(DEFAULT_COMMISSION_BPS)}</dt>
                <dd>{rwf(c)}</dd>
              </div>
              <div className="tot">
                <dt>You receive</dt>
                <dd>{rwf(eg - c)}</dd>
              </div>
            </dl>
          </div>
        </div>
        <form id="apply" className="stack" onSubmit={go} noValidate>
          <h2>Apply to sell</h2>
          <p className="muted">
            We review each shop. You can add products while you wait; they go live once you’re approved.
          </p>
          {session?.user ? (
            <Note tone="warn" title="You’re already signed in">
              A shop needs its own account. Sign out first, then come back here.
            </Note>
          ) : (
            <>
              <Field label="Shop name" error={a.field('business')}>
                <Input value={f.business} onChange={up('business')} autoComplete="organization" />
              </Field>
              <Field label="What do you sell?" error={a.field('tagline')}>
                <Input value={f.tagline} onChange={up('tagline')} placeholder="Bedding and tablecloths" />
              </Field>
              <Field label="Where are you based?" error={a.field('location')}>
                <Input value={f.location} onChange={up('location')} placeholder="Remera, Kigali" />
              </Field>
              <div className="two">
                <Field label="Your name" error={a.field('name')}>
                  <Input value={f.name} onChange={up('name')} autoComplete="name" />
                </Field>
                <Field label="Phone or email" error={a.field('login')}>
                  <Input value={f.login} onChange={up('login')} autoComplete="username" />
                </Field>
              </div>
              <Field label="Password" hint="At least 8 characters" error={a.field('password')}>
                <Input
                  type="password"
                  value={f.password}
                  onChange={up('password')}
                  autoComplete="new-password"
                />
              </Field>
              {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
              <p>
                <Button type="submit" kind="leaf" busy={a.busy}>
                  Send application
                </Button>
              </p>
            </>
          )}
        </form>
      </div>
    </>
  );
}
const LEGAL = {
  privacy: [
    'Privacy',
    [
      [
        'What we keep',
        'Your name, a phone number or email, your registry, and a record of gifts you give or receive. If you give without an account, we keep the name, phone number and message you enter, and what you chose about plans changing.',
      ],
      [
        'Who sees it',
        'Guests see your registry, never your address, phone number or individual contribution amounts. A registry owner sees what each person gave and whether it’s flexible, but not the phone number of someone who gave anonymously. A shop sees your delivery details while it has an order to bring you. The payment provider processes payments; we don’t store card numbers or mobile money PINs.',
      ],
      [
        'Your choices',
        `You can edit or close a registry at any time. To see or delete your personal information, write to ${BRAND.supportEmail}.`,
      ],
    ],
  ],
  terms: [
    'Terms',
    [
      [
        'Gifts and payments',
        'Payments made here go towards the gift or goal selected. A gift is final when the shop confirms the order. If it can’t be supplied, payments are refunded, or set aside for up to 30 days if the giver allowed it to be used elsewhere on the same registry.',
      ],
      [
        'Goals',
        'Money given towards a goal is paid to the person or company the owner names, after we’ve checked the request. It isn’t paid out as cash. Holding money for goals may need a licensed payment partner in Rwanda, and this must be settled before launch.',
      ],
      [
        'Moving money',
        'An owner may move flexible money between gifts and goals on one registry. Money given for one thing only moves with the giver’s consent. Each move is recorded and shown to the giver.',
      ],
      [
        'Gifts from other websites',
        'These are links. We don’t sell, deliver or guarantee them, and the other shop’s terms apply.',
      ],
      [
        'Shops',
        'Each shop is responsible for the products it lists, its delivery and its warranties. Commission is agreed with each shop separately.',
      ],
    ],
  ],
} as const;
export function Legal({ doc }: { doc: 'privacy' | 'terms' }) {
  const [t, s] = LEGAL[doc];
  return (
    <div className="wrap mid page legal">
      <h1>{t}</h1>
      <div style={{ margin: '22px 0' }}>
        <Note tone="warn" title="Draft">
          This describes how the product works today. It needs review by a Rwandan lawyer, including against
          the 2021 data protection law, before launch.
        </Note>
      </div>
      {s.map(([h, b]) => (
        <section key={h}>
          <h2>{h}</h2>
          <p>{b}</p>
        </section>
      ))}
    </div>
  );
}
export const NotFound = () => (
  <Empty
    title="This page isn’t here"
    action={
      <Link className={btn()} to="/">
        Go to the homepage
      </Link>
    }
  >
    The link may be old or mistyped. If someone sent you a registry, ask them to send it again.
  </Empty>
);
