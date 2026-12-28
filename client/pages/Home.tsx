import { Check } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { OCCASIONS, rwf } from '../../shared/domain';
import { host, useLoad } from '../lib/api';
import { useSession } from '../lib/session';
import { Footer, Shell } from '../ui/Layout';
import { FindForm, type Product, ProductCard, findTarget } from '../ui/gifts';
import { More, Pic, Weave, btn } from '../ui/index';
const TILES = [
  ['wedding', 'Weddings'],
  ['birthday', 'Birthdays'],
  ['baby', 'Baby showers'],
  ['graduation', 'Graduations'],
  ['home', 'Housewarmings'],
  ['festive', 'Christmas'],
] as const;
const POOL = [
  ['Uncle Théogène', 200000],
  ['The team at work', 300000],
  ['Divine', 100000],
  ['A friend, quietly', 50000],
] as const;
export default function Home() {
  const nav = useNavigate(),
    { session } = useSession(),
    popular = useLoad<Product[]>('/products?'),
    raised = POOL.reduce((s, p) => s + p[1], 0),
    total = 850000;
  return (
    <Shell tint="#e0bfb0">
      <section className="hero">
        <div className="wrap hero-text">
          <h1>The gifts you’d really love</h1>
          <p>
            Make one list for your wedding, your baby, your new home or your next big step. Friends give a
            gift from it, or put money together for a fridge, a flight or your school fees.
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link className={btn()} to="/create">
              Create a registry
            </Link>
            {session?.demo ? (
              <Link className={btn('secondary')} to="/r/aline-and-eric">
                See an example
              </Link>
            ) : (
              <Link className={btn('secondary')} to="/find">
                Find a registry
              </Link>
            )}
          </div>
        </div>
        <img
          className="hero-img"
          src={host.asset('/img/s/hero.jpg')}
          alt="A green armchair stacked with wrapped gifts, surrounded by woven baskets, cooking pots, a lamp, a suitcase and plants"
          fetchPriority="high"
          width={1800}
          height={1200}
        />
      </section>
      <section className="find">
        <div className="wrap">
          <FindForm onSearch={(q) => nav(findTarget(q))} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <h2>Three steps, about five minutes</h2>
          </div>
          <ol className="how">
            <li>
              <div className="shot">
                <div className="mini mini-pick">
                  {['fridge', 'pots', 'linen', 'basket', 'lamp', 'dinner'].map((k, i) => (
                    <span key={k}>
                      <Pic src={`/img/p/${k}.jpg`} />
                      {i % 2 === 0 && (
                        <b>
                          <Check size={14} />
                        </b>
                      )}
                    </span>
                  ))}
                </div>
              </div>
              <h3>Choose what you’d love</h3>
              <p className="muted">Pick from shops in Rwanda, or add anything else with a photo or a link.</p>
            </li>
            <li>
              <div className="shot">
                <div className="mini mini-chat">
                  <Pic src="/img/s/wedding.jpg" />
                  <div>
                    <strong>Aline & Eric: gift registry</strong>
                    <small>We’re getting married, and moving into our first place together…</small>
                  </div>
                </div>
              </div>
              <h3>Send one link</h3>
              <p className="muted">
                It opens straight from WhatsApp. Guests don’t sign up or download anything.
              </p>
            </li>
            <li>
              <div className="shot">
                <div className="mini mini-pay">
                  <strong>Reading armchair</strong>
                  <Weave value={190000} total={285000} />
                  <span className="num">
                    {rwf(190000)} of {rwf(285000)}
                  </span>
                </div>
              </div>
              <h3>It really happens</h3>
              <p className="muted">
                Shops deliver your gifts. For goals, we pay the airline, school or supplier.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="wrap" aria-labelledby="occ">
        <div className="band-head">
          <h2 id="occ">Whatever you’re celebrating</h2>
          <p className="lead">
            Anniversaries, milestones and fresh starts too. If people are asking what to bring, you’ve got a
            reason to make a list.
          </p>
        </div>
        <div className="occ">
          {TILES.map(([id, label]) => (
            <Link key={id} to={`/create?for=${id}`}>
              <i>
                <Pic src={`/img/s/${OCCASIONS.find((o) => o.id === id)!.cover}.jpg`} />
              </i>
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="row between" style={{ marginBottom: 30 }}>
            <h2>What people are asking for</h2>
            <More to="/gifts">Browse all gifts</More>
          </div>
          <div className="grid is-4 home-shelf">
            {(popular.data ?? []).slice(0, 4).map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
            {!popular.data && Array.from({ length: 4 }, (_, i) => <div key={i} className="sk sk-card" />)}
          </div>
        </div>
      </section>

      <section className="group band">
        <div className="wrap split">
          <Pic src="/img/s/groupgift.jpg" alt="A fridge tied with a burgundy ribbon and bow" />
          <div className="group-copy">
            <h2>Nobody has to buy the fridge alone</h2>
            <p className="lead">
              Any gift can be shared. Everyone gives what they can, from 500 RWF, and we order it once it’s
              covered.
            </p>
            <div>
              <ul className="pool">
                {POOL.map(([n, a]) => (
                  <li key={n}>
                    <span>{n}</span>
                    <strong>{rwf(a)}</strong>
                  </li>
                ))}
              </ul>
              <div style={{ marginTop: 18 }}>
                <Weave value={raised} total={total} tall label="Example fridge fund" />
              </div>
              <p className="pool-end">
                <strong>{rwf(raised)} raised</strong>
                <span>{rwf(total - raised)} to go</span>
              </p>
            </div>
            <p style={{ color: '#cfdacb' }}>
              An example. Guests see the total, but only the registry owner sees who gave what.
            </p>
            <More to="/help#group">What if it isn’t reached?</More>
          </div>
        </div>
      </section>

      <section className="band dream">
        <div className="wrap split">
          <div className="stack" style={{ gap: 22 }}>
            <h2>Some gifts don’t come in a box</h2>
            <p className="lead">
              A fellowship abroad. The last year of a degree. A first sewing machine. Add a goal beside your
              gifts, say why it matters, and let people give any amount. It goes to whoever has to be paid.
            </p>
            <p className="row">
              <Link className={btn()} to="/create?for=milestone">
                Start with a goal
              </Link>
              {session?.demo && <More to="/r/alines-fellowship">See one</More>}
            </p>
          </div>
          <div className="dream-card">
            <Pic
              src="/img/s/journey.jpg"
              alt="A suitcase, a globe on a stack of books and a paper aeroplane"
            />
            <div>
              <h3>My flight to Accra</h3>
              <div className="goal-sum">
                <p className="goal-raised">
                  <strong>{rwf(650000)}</strong>
                  <span>of {rwf(1000000)}</span>
                </p>
                <Weave value={650000} total={1000000} tall label="Example goal" />
                <p className="goal-left">
                  <span>65% there</span>
                  <span>{rwf(350000)} to go</span>
                </p>
              </div>
              <p className="muted small">An example.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="band" style={{ paddingTop: 0 }}>
        <div className="wrap split" style={{ alignItems: 'start' }}>
          <div className="stack">
            <h2>You’ll always know where your money is</h2>
            <p className="lead">Giving online should feel as certain as handing over an envelope.</p>
          </div>
          <div className="trust">
            <div>
              <h3>It’s never paid out as cash</h3>
              <p>Shops are paid for gifts, and airlines, schools or suppliers for goals.</p>
            </div>
            <div>
              <h3>Nothing moves without your say</h3>
              <p>
                If plans change, we ask you first or refund you, unless you’ve said the money may help with
                something else on the list.
              </p>
            </div>
            <div>
              <h3>You can follow it</h3>
              <p>
                Your receipt shows each step, from the day you give to the day it’s used. No account needed.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="shops">
        <div className="wrap row between">
          <div>
            <h2>Run a shop?</h2>
            <p>
              Put your products where people are already choosing gifts. Listing is free, and orders arrive
              fully paid.
            </p>
          </div>
          <Link className={btn('leaf')} to="/sell">
            Sell on Impano
          </Link>
        </div>
      </section>
      <section className="last">
        <div className="wrap">
          <h2>What would you put on yours?</h2>
          <Link className={btn()} to="/create">
            Create a registry
          </Link>
        </div>
      </section>
      <Footer />
    </Shell>
  );
}
