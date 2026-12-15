import { Link } from 'react-router-dom';
import { Shield, Check, AlertTriangle, Clock, CreditCard, ArrowLeft } from 'lucide-react';
import { AI_DISCLAIMER_TEXT } from '../lib/aiDisclaimer';
import { BUNDLES, BUNDLE_MONTHS } from '../../lib/bundles';
import { CREDIT_ROLLOVER_RULE, CREDIT_EXPIRY_RULE } from '../../lib/creditPolicy';

const exampleA = BUNDLES[1];
const exampleB = BUNDLES[2];
const exampleTotal = exampleA.credits + exampleB.credits;

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-ink-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <Link to="/" className="inline-flex items-center gap-2 text-purple-400 hover:text-purple-300 mb-8">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>

        <h1 className="text-4xl font-black text-white mb-4">Credit & Cancellation Policy</h1>
        <p className="text-lg text-ink-400 mb-6">Last updated: December 2026</p>

        {/* Quoted verbatim from lib/aiDisclaimer so the policy and the
            in-app acknowledgement gate can never drift apart. */}
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-5 mb-10" role="note">
          <p className="text-amber-200 font-semibold mb-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> AI-generated content notice</p>
          <p className="text-amber-200 text-sm leading-relaxed">{AI_DISCLAIMER_TEXT}</p>
        </div>

        <div className="space-y-12">
          {/* Non-Refundable Credits */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-purple-500/15 flex items-center justify-center flex-shrink-0">
                <Shield className="w-6 h-6 text-purple-300" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">Credits Are Non-Refundable</h2>
                <p className="text-ink-400 leading-relaxed mb-4">
                  All credits are <strong>non-refundable once spent</strong>. This includes:
                </p>
                <ul className="space-y-2 text-ink-400">
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Credits used for video generation</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Credits used for AI photo editing</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Credits used for virtual staging</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Credits used for any other AI features</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Credits spent on AI-generated results you consider unsatisfactory — AI can make mistakes, and results you are unhappy with are not refundable</span>
                  </li>
                </ul>
                <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-4 mt-4">
                  <p className="text-sm text-purple-200">
                    <strong>Important:</strong> By purchasing credits, you acknowledge that all credits are non-refundable once used. 
                    Please ensure you are satisfied with our free trial before making a purchase.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Subscription Cancellations */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-yellow-500/15 flex items-center justify-center flex-shrink-0">
                <Clock className="w-6 h-6 text-yellow-300" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">Cancellations and Old Plans</h2>
                <p className="text-ink-400 leading-relaxed mb-4">
                  Credits are sold as 12-month bundles. You pay once, upfront, and there is nothing to cancel. Old monthly and annual plans are closed to new customers. Existing subscribers on an old plan keep renewing until they cancel. When you cancel an old plan, you keep access to your remaining credits until the end of your current billing period. 
                  <strong> No refunds are issued for the current period.</strong>
                </p>
                <ul className="space-y-2 text-ink-400">
                  <li className="flex items-start gap-2">
                    <span className="text-yellow-300 mt-1">•</span>
                    <span>Old monthly and annual plans: closed to new customers, existing subscribers only</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-yellow-300 mt-1">•</span>
                    <span>Cancelling an old plan: access continues until the end of the current billing period</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-yellow-300 mt-1">•</span>
                    <span>Credits already in your account stay usable until their expiry date — 365 days after they were added</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Purchased credits */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-500/15 flex items-center justify-center flex-shrink-0">
                <CreditCard className="w-6 h-6 text-blue-300" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">Purchased credits (Top-ups)</h2>
                <p className="text-ink-400 leading-relaxed mb-4">
                  Credits purchased as top-ups are <strong>non-refundable</strong> and <strong>expire 365 days after purchase</strong>.
                  They stay in your balance until they expire.
                </p>
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
                  <p className="text-sm text-blue-200">
                    <strong>Note:</strong> A failed render is refunded automatically. Credits are only lost at their expiry date.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Downgrades */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-purple-500/15 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-6 h-6 text-purple-300" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">No Renewals</h2>
                <p className="text-ink-400 leading-relaxed mb-4">
                  A bundle is a one-time payment. It does not renew, and there is no plan to downgrade or cancel. When you need more credits, buy another bundle at any time.
                  
                </p>
                <ul className="space-y-2 text-ink-400">
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>No recurring charge</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>All credits are valid for 365 days from the day each bundle is added</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-300 mt-1">•</span>
                    <span>Old monthly and annual plans are closed to new customers</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Upgrades */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-green-500/15 flex items-center justify-center flex-shrink-0">
                <Check className="w-6 h-6 text-green-300" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">Buying More Credits</h2>
                <p className="text-ink-400 leading-relaxed mb-4">
                  There is no monthly billing. If you need more credits, buy another bundle at any time. The new credits are added to your balance.
                </p>
                <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
                  <p className="text-sm text-green-200">
                    <strong>Example:</strong> You buy the {exampleA.name} bundle (R{exampleA.zar} for {exampleA.credits} credits). You later buy the {exampleB.name} bundle (R{exampleB.zar} for {exampleB.credits} credits) = 
                    you pay R{exampleB.zar} once and your balance grows by {exampleB.credits} credits. All {exampleTotal.toLocaleString('en-ZA')} credits are valid for 365 days from the day each bundle is added.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Credit Expiry */}
          <section>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center flex-shrink-0">
                <Clock className="w-6 h-6 text-ink-400" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">Credit Expiry Policy</h2>
                <div className="space-y-4">
                  <div>
                    <h3 className="font-semibold text-white mb-1">Bundle Credits</h3>
                    <p className="text-ink-400 text-sm">
                      One payment covers {BUNDLE_MONTHS} months. {CREDIT_ROLLOVER_RULE} {CREDIT_EXPIRY_RULE}
                    </p>
                  </div>
                  <div>
                    <h3 className="font-semibold text-white mb-1">Purchased credits (Top-ups)</h3>
                    <p className="text-ink-400 text-sm">
                      Expire 365 days after purchase. Cancelling an old plan does not remove them.
                    </p>
                  </div>
                  <div>
                    <h3 className="font-semibold text-white mb-1">Gifted Credits</h3>
                    <p className="text-ink-400 text-sm">
                      Same 365-day rule from the day they are received.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Contact */}
          <section className="border-t border-white/10 pt-8">
            <h2 className="text-2xl font-bold text-white mb-4">Questions?</h2>
            <p className="text-ink-400 mb-4">
              If you have questions about our refund policy or need assistance, please contact our support team.
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <a href="mailto:support@propreel.co.za" className="btn btn-primary">
                Email Support
              </a>
              <Link to="/contact" className="btn glass text-white hover:bg-white/10">
                Contact Form
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
