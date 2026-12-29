import React from "react";
import { Link } from "react-router-dom";
import { useSiteConfig } from "../hooks/useSiteConfig";

/** The app shows the same text (PrivacyPolicyScreen): change both together. */
const sections: { title: string; intro?: string; items: string[] }[] = [
  {
    title: "What we collect",
    items: [
      "Your details when you sign up: name, email, WhatsApp number, age range, gender and the course you choose. If you sign in with Google, we get your name and email from Google.",
      "Your payments: amount, date, reference, payment method and the email you paid with. Paystack handles your card or bank details. We never see or store them.",
      "Your learning: how far you've watched each recording and which updates you've read.",
      "Your messages: what you write to Gideon in the chat, any screenshots you attach, and messages you send through forms on the website.",
      "Visits to our public web pages, counted with Google Analytics. We don't use analytics in the student area or the app.",
    ],
  },
  {
    title: "How we use it",
    items: [
      "To run your account, unlock the weeks you've paid for and show your classes and recordings.",
      "To answer your questions and send class reminders and updates.",
      "To confirm payments, sort out payment problems and keep our accounts.",
      "To keep the service safe, for example by limiting repeated requests.",
    ],
  },
  {
    title: "Who handles it for us",
    intro: "We don't sell your data. We share only what these services need to do their job:",
    items: [
      "Google Firebase: sign-in, database and file storage. Your data may be stored outside Nigeria.",
      "Paystack: payments.",
      "YouTube: plays class recordings, and may collect data about the viewing.",
      "WhatsApp: only if you choose to message us there.",
    ],
  },
  {
    title: "How long we keep it",
    items: [
      "We keep your data while you have an account.",
      "When you delete your account, we delete your profile, watch progress, chat, screenshots and sign-in.",
      "We keep payment records (email, amount, date and reference) after that, for accounting and refunds.",
    ],
  },
  {
    title: "Your choices",
    items: [
      "See and change your name and WhatsApp number in your account.",
      "Ask us for a copy of your data, or to correct it.",
      "Turn notifications off in the app's settings.",
      "Delete your account yourself, in the app or on the website.",
      "If you're unhappy with how we handle your data, you can complain to the Nigeria Data Protection Commission.",
    ],
  },
  {
    title: "Students under 18",
    items: ["If you're under 18, ask a parent or guardian before you sign up or pay. They can contact us about your data at any time."],
  },
];

const PrivacyPolicy: React.FC = () => {
  const { config } = useSiteConfig();
  return (
    <div className="py-24 max-w-4xl mx-auto px-6 prose dark:prose-invert prose-slate prose-blue prose-lg bg-white dark:bg-slate-900 transition-colors">
      <div className="text-center not-prose mb-16">
        <h1 className="text-4xl md:text-5xl font-bold text-blue-900 dark:text-white mb-4">Privacy Policy</h1>
        <p className="text-xl text-slate-600 dark:text-slate-400">What CodeWithGideon knows about you, and what you can do about it.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 p-8 md:p-12 rounded-3xl border border-gray-100 dark:border-slate-700 shadow-sm space-y-8">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl font-bold text-blue-900 dark:text-teal-400 mb-3">{s.title}</h2>
            {s.intro ? <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-4">{s.intro}</p> : null}
            <ul className="list-disc pl-5 text-slate-600 dark:text-slate-300 space-y-2">
              {s.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}

        <section>
          <h2 className="text-xl font-bold text-blue-900 dark:text-teal-400 mb-3">Contact</h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Questions about your data? Email{" "}
            <a href={`mailto:${config.contactEmail}`} className="break-all font-bold text-teal-700 dark:text-teal-300">
              {config.contactEmail}
            </a>
            . To delete your account, see{" "}
            <Link to="/delete-account" className="font-bold text-teal-700 dark:text-teal-300">
              how to delete your account
            </Link>
            .
          </p>
        </section>

        <section className="pt-8 border-t border-gray-100 dark:border-slate-700">
          <p className="text-sm text-slate-500 dark:text-slate-400">Last updated: 29 December 2026. If we change this policy, the new version goes on this page.</p>
        </section>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
