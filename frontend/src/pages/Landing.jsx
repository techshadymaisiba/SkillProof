import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { useAuth } from '../auth/useAuth.js'

const PROBLEMS = [
  {
    icon: 'bi-file-earmark-x',
    title: "Training doesn't always come with a certificate",
    text: 'Many skilled people learned on the job, from a master, or simply by doing the work for years. Nothing on paper shows it.',
  },
  {
    icon: 'bi-geo-alt',
    title: 'Reputation stays local',
    text: 'Word of mouth works until you meet a new customer, move to a new town, or want to grow beyond the people who already know you.',
  },
  {
    icon: 'bi-question-circle',
    title: 'Customers are left guessing',
    text: 'Without evidence, hiring is a gamble. Good workers pay for it, because they look the same as everyone else.',
  },
]

const STEPS = [
  { title: 'Create your profile', text: 'Join as a worker and describe your trade, your experience and where you work.' },
  { title: 'Record completed work', text: 'Each finished job becomes an entry in your work history.' },
  { title: 'Have it confirmed', text: 'The customers you worked for can confirm that the job was done.' },
  { title: 'Let it speak for you', text: 'Over time your history shows repeat customers, feedback and evidence of your skill.' },
]

const REPUTATION = [
  { icon: 'bi-clipboard-check', title: 'Completed jobs', text: 'A history of work that was actually done.' },
  { icon: 'bi-arrow-repeat', title: 'Repeat customers', text: 'People who came back are the strongest signal there is.' },
  { icon: 'bi-chat-quote', title: 'Customer feedback', text: 'What customers say, tied to a real job.' },
  { icon: 'bi-camera', title: 'Evidence of the work', text: 'Photos and details that show how well it was done.' },
]

function JoinButtons({ light = false }) {
  const { isAuthenticated } = useAuth()
  if (isAuthenticated) {
    return (
      <Link to="/account" className={`btn ${light ? 'btn-amber' : 'btn-primary'} btn-lg`}>
        Go to your account
      </Link>
    )
  }
  return (
    <div className="d-flex flex-column flex-sm-row gap-2">
      <Link to="/register?role=worker" className={`btn ${light ? 'btn-amber' : 'btn-primary'} btn-lg`}>
        Join as a worker
      </Link>
      <Link to="/register?role=customer" className={`btn ${light ? 'btn-outline-light' : 'btn-outline-primary'} btn-lg`}>
        I'm looking to hire
      </Link>
    </div>
  )
}

export default function Landing() {
  const location = useLocation()

  // Support links like /#how-it-works from any page.
  useEffect(() => {
    if (!location.hash) return
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [location.hash])

  return (
    <>
      <section className="sp-hero">
        <div className="container">
          <div className="row align-items-center gy-5">
            <div className="col-lg-7">
              <p className="sp-eyebrow">For every trade, from wiring to tailoring</p>
              <h1 className="sp-hero-title">Proof of skill beyond the&nbsp;certificate.</h1>
              <p className="sp-lead">
                SkillProof helps independent tradespeople build a reputation from what they have actually
                done: the jobs completed, the customers who came back, and the evidence of the work itself.
                Skilled workers deserve recognition for what they can demonstrate, not only for what they
                can show on paper.
              </p>
              <JoinButtons />
              <p className="sp-fineprint">
                SkillProof is in early development. You can create an account today.
              </p>
            </div>

            <div className="col-lg-5">
              <figure className="sp-record" aria-label="Illustrative example of a work record">
                <figcaption className="sp-record-tag">
                  <i className="bi bi-info-circle" aria-hidden="true"></i> Illustrative example, not a real job
                </figcaption>
                <p className="sp-record-title">Rewiring a three-bedroom house</p>
                <p className="sp-record-meta">Electrician · Completed</p>
                <ul className="sp-record-list list-unstyled">
                  <li><i className="bi bi-check2-circle" aria-hidden="true"></i> Confirmed by the customer</li>
                  <li><i className="bi bi-arrow-repeat" aria-hidden="true"></i> Second job for the same household</li>
                  <li><i className="bi bi-camera" aria-hidden="true"></i> Before and after photos attached</li>
                </ul>
              </figure>
            </div>
          </div>
        </div>
      </section>

      <section className="sp-section sp-rule" aria-labelledby="problem-title">
        <div className="container">
          <div className="row">
            <div className="col-lg-5">
              <p className="sp-eyebrow">The problem</p>
              <h2 id="problem-title" className="sp-h2">Real skill, no paper trail.</h2>
              <p className="sp-body-lg">
                A great electrician or tailor can work for decades and still start from zero with every new
                customer.
              </p>
            </div>
            <div className="col-lg-7">
              <ul className="list-unstyled sp-problems">
                {PROBLEMS.map((item) => (
                  <li key={item.title}>
                    <i className={`bi ${item.icon}`} aria-hidden="true"></i>
                    <div>
                      <h3 className="sp-h4">{item.title}</h3>
                      <p>{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="sp-section sp-paper" aria-labelledby="how-title">
        <div className="container">
          <p className="sp-eyebrow">How it works</p>
          <h2 id="how-title" className="sp-h2">From finished job to lasting reputation.</h2>
          <ol className="sp-steps list-unstyled">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="sp-step-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="sp-h4">{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="sp-fineprint mb-0">
            Account creation is available now. Work records, confirmation and reputation features are being
            built in later stages.
          </p>
        </div>
      </section>

      <section className="sp-section sp-dark" aria-labelledby="rep-title">
        <div className="container">
          <div className="row gy-5">
            <div className="col-lg-5">
              <p className="sp-eyebrow sp-eyebrow-light">Worker reputation</p>
              <h2 id="rep-title" className="sp-h2">A reputation made of work, not claims.</h2>
              <p className="sp-body-lg">
                Anyone can say they are good. A SkillProof profile is meant to show it, with a record that
                customers can see and trust.
              </p>
              <p className="sp-fineprint sp-fineprint-light">
                This describes what profiles are being designed to show. It is not yet available.
              </p>
            </div>
            <div className="col-lg-7">
              <ul className="sp-concepts list-unstyled">
                {REPUTATION.map((item) => (
                  <li key={item.title}>
                    <i className={`bi ${item.icon}`} aria-hidden="true"></i>
                    <h3 className="sp-h4">{item.title}</h3>
                    <p>{item.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="sp-section sp-cta" aria-labelledby="cta-title">
        <div className="container">
          <h2 id="cta-title" className="sp-h2">Ready to put your work on the record?</h2>
          <p className="sp-body-lg mb-4">
            Create an account as a worker, or as a customer who wants to work with skilled people.
          </p>
          <JoinButtons />
          <p className="sp-auth-switch text-start mt-4">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </div>
      </section>
    </>
  )
}
