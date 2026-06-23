const STEPS = [
  { icon: "📸", title: "Scan your kitchen", body: "Snap your fridge and pantry — Claude reads what you already have so it stays off the list." },
  { icon: "🗓", title: "Plan the week", body: "A household-aware 5-day plan: chicken-led mains for the meat-eaters, a veg-or-fish option alongside." },
  { icon: "🛒", title: "Build your shop", body: "Your meals, what's due to reorder, every-shop staples and the week's offers — combined into one list." },
  { icon: "🤖", title: "Just ask", body: "Say or type “we're low on washing-up liquid” — it finds the exact product you buy and adds it." },
];

const FEATURES = [
  { icon: "🔁", title: "Knows your rhythm", body: "Learns how often you buy each thing from 3 years of orders, and flags what's due to reorder." },
  { icon: "🔖", title: "Spots the offers", body: "Matches the week's Sainsbury's deals to what you actually buy, so you stock up at the right time." },
  { icon: "🔍", title: "Finds anything", body: "Searches the full 5,000-product Sainsbury's catalogue for things you've never bought before." },
  { icon: "🧺", title: "Fills the basket", body: "Builds your Sainsbury's trolley for you — then stops so you review and check out yourself." },
];

const FOODS = ["🥑", "🍅", "🧀", "🥦", "🍗", "🥖", "🥛", "🫐", "🥚", "🍝", "🐟", "🥕"];

export function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="landing">
      <section className="lHero">
        <div className="lHeroText">
          <div className="lBrand"><span className="lLogo">🥕</span> Pantry Pal</div>
          <h1>Your kitchen, planned.<br />Your shop, sorted.</h1>
          <p className="lLead">
            A smart Sainsbury's shopping assistant for your household. It plans your meals, remembers
            what you buy and how often, spots the deals worth grabbing, and fills your basket — so the
            weekly shop almost does itself.
          </p>
          <div className="lCtas">
            <button className="btn primary lg" onClick={onEnter}>Get started →</button>
            <a className="btn lg" href="#how">See how it works</a>
          </div>
        </div>
        <div className="lCollage" aria-hidden="true">
          {FOODS.map((f, i) => (
            <span className="lTile" key={i} style={{ ["--i" as string]: String(i) }}>{f}</span>
          ))}
        </div>
      </section>

      <section className="lSection" id="how">
        <h2 className="lH2">How it works</h2>
        <div className="lSteps">
          {STEPS.map((s, i) => (
            <div className="lStep" key={s.title}>
              <div className="lStepNo">{i + 1}</div>
              <div className="lStepIcon">{s.icon}</div>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lSection">
        <h2 className="lH2">Why it's different</h2>
        <div className="lFeatures">
          {FEATURES.map((f) => (
            <div className="lFeature" key={f.title}>
              <span className="lFeatureIcon">{f.icon}</span>
              <div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="lFinal">
        <h2>Ready to make the weekly shop effortless?</h2>
        <button className="btn primary lg" onClick={onEnter}>Open Pantry Pal →</button>
        <p className="muted" style={{ marginTop: 14, fontSize: 12 }}>
          Private, personal-use app. It automates a logged-in Sainsbury's session to fill your basket — never checks out for you.
        </p>
      </section>
    </div>
  );
}
