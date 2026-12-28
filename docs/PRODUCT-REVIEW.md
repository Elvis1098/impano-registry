# Product review, December 2026

Written before any code was changed, from three separate passes: a walk through the running site, and two AI reviewers that had not worked on it (one on design and conversion, one on engineering and money). None of this is a review by an outside person.

## Scores before

| Area | /10 | Why |
|---|---|---|
| Visual design | 7 | Consistent and recognisably its own, but impersonal: no people, one style of 3D prop everywhere |
| User experience | 6.5 | Nothing is broken on the main path, but there's too much to read and some steps go backwards |
| Public registry | 6 | Guests can't tell who runs it; a dear fridge fills the first screen; 8½ phone screens long |
| Contribution | 6.5 | Honest totals and no account, but a compulsory worrying question and no way to simply give money |
| Mobile | 6.5 | Fits and works; long pages, hidden tabs, a buried publish button |
| Functionality | 7 | Broad, with real faults in refunds, consent and shared links |
| Technical quality | 6.5 | Strong money model; gaps where features meet; code too dense to review easily |
| Commercial readiness | 4.5 | Payments are simulated, English only, no real shops or people yet |

## Findings, most important first

### Critical: promises the product breaks
| # | What is wrong | Where | Effect | Recommendation |
|---|---|---|---|---|
| 1 | A giver agrees to move money to "School fees"; the owner has renamed it "My new phone" before they answer, and the money goes there | goals, custom gifts, consent answers | Breaks the central consent promise; invites fraud | Fix the name while a question is open, and refuse if it differs |
| 2 | If an order is cancelled while someone is paying, their money is accepted and stranded: no gift, no refund | payments | Someone loses money silently | Cancelling ends open checkouts; late money is refunded |
| 3 | Refunding a complaint can refund the wrong people and leave out the one who complained | admin cases | Wrong refunds, angry givers | Refund where that person's money is now |
| 4 | The refund date shown to givers can be missed in three ways | deadlines | A written promise not kept | Judge from today's totals; dates never move because money was split |
| 5 | A tall phone photo used as a cover cuts off people's heads | covers | The most personal moment of making a registry goes wrong, and WhatsApp shows it | Frame tall photos from the top; give them a taller frame |

### High: trust and conversion
| # | What is wrong | Where | Effect | Recommendation |
|---|---|---|---|---|
| 6 | A guest can't tell who is behind a registry | registry top | The first question on WhatsApp is "is this really them?" | Show the organiser's name, photo and how long they've been here; prompt owners for a photo |
| 7 | You can't simply give an amount | whole giving flow | In Rwanda giving money is the normal gift. Today the guest must first choose an object | "Give any amount, they choose": used only on this registry, never cash, refunded if unused |
| 8 | "Ask friends to join in" about a fridge links to the top of a long page | gift sheet, link previews | The friend has to hunt for it, and many won't | Link to the gift, with its own preview |
| 9 | Checkout ends with a compulsory, vague question, even for a lamp paid in full; the error stays after answering | checkout | Doubt at the moment of paying | Safe answer already chosen and explained in a line; ask plainly only when it matters |
| 10 | After a declined payment, "Try again" forgets the amount | receipt | MoMo payments fail often. Each retry is a chance to leave | Return with everything filled in |
| 11 | A dear gift fills the first screen; affordable ones start four screens down | registry list | Many guests decide it's beyond them | Compact lead, affordable gifts early, clear buttons |
| 12 | Gift photos are 116 px and can't be opened | gift sheet | For a custom gift the photo is the only evidence | Large photo, tap to enlarge |
| 13 | English only | everywhere | Older relatives, often the givers, are excluded | Professional Kinyarwanda, then French |

### Medium
| # | What is wrong | Where | Recommendation |
|---|---|---|---|
| 14 | Custom gifts say "we check the seller" and "we haven't checked the seller" together | gift sheet | One true sentence |
| 15 | One hostile web page pasted as a link could freeze the server | link reading | Bound the work |
| 16 | Titles of private goals appear in public history | goal history | Say "another goal" |
| 17 | A stranger can reserve, release, and still read the handover note | reservations | Hide it after release |
| 18 | A shop can rename a gift people have paid towards; an owner can rewrite a funded custom gift's description | shops, custom gifts | Fix it once money is in |
| 19 | A blocked registry can still spend | owner actions | Refuse |
| 20 | "Link only" addresses can be guessed from the title | creation | Add a random ending |
| 21 | Private registries are shared without mentioning the code | sharing | Say so in the message |
| 22 | Publish is buried under a long preview; the cover prompt is weak and last | creation | Publish always in reach; photo first |
| 23 | No product visible when choosing gifts | creation | One row of filters |
| 24 | Seven owner tabs, three off-screen; no single "do this next" | owner pages | Four tabs and a next step |
| 25 | Home is eleven phone screens and says the same five things twice | home | Halve it |
| 26 | Saving a product from an old form undoes stock sold meanwhile | shops | Only change stock when it was edited |
| 27 | Payment timeouts, slow refunds and wrong amounts aren't handled | provider seam | Needed before any real provider |
| 28 | Every page view re-checks the whole database | performance | Indexes |
| 29 | Lines of code run to 1,000 characters | codebase | Format it |

## Five biggest weaknesses
1. Guests can't tell who they are giving to.
2. The most natural Rwandan gift, an amount of money, isn't offered.
3. Consent and refund promises fail in corner cases.
4. Pages are long and wordy; affordable gifts are buried.
5. English only, with simulated payments.

## Five biggest opportunities
1. "Give any amount, they choose", with the protections already built.
2. A registry that opens with the real person's face and name.
3. Links to one gift that show its photo and what's left: made for WhatsApp groups.
4. A checkout that is amount, name, pay.
5. Being the one place where a giver can always see where their money is, which is only worth claiming if it is never wrong.

## Redesign first
1. Top of the registry and the gift list
2. The gift sheet and what gets shared from it
3. The giving page

## The plan, after it was challenged

The draft plan was given to one of the AI reviewers to argue with. What changed because of that:
- "Member since" was dropped: most owners join the same week, so it would make honest people look suspicious. Nothing may suggest that Impano has verified anybody.
- "Give any amount" is the owner's choice, sits after the first gifts, is never called cash, and carries a refund date. It comes after the money faults are fixed, not before.
- The organiser's full name is shown only if they agree.
- Consent defaults to the giver's safest answer, in plain sight, and never to "flexible". Fewer people will allow changes. Permission nobody noticed giving isn't worth having.
- Shorter words must not lose the refund date, who gets paid, or "Impano doesn't sell this".
- Kinyarwanda is not machine-translated here. A wrong word about consent or refunds could mislead someone about their money.

Order of work: 1. consent, refunds and complaints. 2. Checkout and retry. 3. Sharing one gift. 4. Who it's for, and photos. 5. The gift list. 6. Creating. 7. Any amount. 8. Owner pages and home. 9. Remaining engineering. 10. Formatting the code.

## After the work

Scored by the same AI that did the work, so read these as a self-assessment. Nobody outside the project has used it yet.

| Area | Before | After | What holds it back now |
|---|---|---|---|
| Visual design | 7 | 7.5 | Still no people in our own pictures; warmth depends on owners adding a photo |
| User experience | 6.5 | 8 | Not tried by real guests |
| Public registry | 6 | 8 | The organiser's name isn't an identity check |
| Contribution | 6.5 | 8 | The real MoMo step will be harder than the test one |
| Mobile | 6.5 | 8 | Tested in an emulated phone browser, not on real, slow phones |
| Functionality | 7 | 8 | Messages to givers are still sent by hand |
| Technical quality | 6.5 | 7.5 | Some long components; one server, one database file |
| Commercial readiness | 4.5 | 5 | Payments simulated, English only, no real shops |

Findings 1 to 12 and 14 to 29 are done. Finding 13, Kinyarwanda and French, is not: it needs a professional translator. The idea of showing how long an organiser has had an account was dropped, because it could read as a check we don't make.

Known gaps: money for a goal or gift that reached its price but was never used has no automatic refund; administrators' menu still has fifteen entries; our pictures show objects, not people.
