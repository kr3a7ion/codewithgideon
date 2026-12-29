import React from "react";
import { Link } from "react-router-dom";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { mbtn } from "../src/marketing/ui";

/** Public steps for deleting an account. Google Play links here, so it must
 *  work without the app and without signing in. */
const DeleteAccount: React.FC = () => {
  const { config } = useSiteConfig();
  const mail = `mailto:${config.contactEmail}?subject=${encodeURIComponent("Delete my CodeWithGideon account")}`;
  const text = "text-slate-600 dark:text-slate-300";
  const heading = "text-xl font-bold text-blue-900 dark:text-teal-400 mb-3";
  return (
    <div className="py-24 max-w-4xl mx-auto px-6 prose dark:prose-invert prose-slate prose-blue prose-lg bg-white dark:bg-slate-900 transition-colors">
      <div className="text-center not-prose mb-16">
        <h1 className="text-4xl md:text-5xl font-bold text-blue-900 dark:text-white mb-4">Delete your account</h1>
        <p className="text-xl text-slate-600 dark:text-slate-400">For the CodeWithGideon website and app. It's one account for both.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 p-8 md:p-12 rounded-3xl border border-gray-100 dark:border-slate-700 shadow-sm space-y-8">
        <section>
          <h2 className={heading}>On the website</h2>
          <ol className={`list-decimal pl-5 space-y-2 ${text}`}>
            <li>Log in and open Payments &amp; account.</li>
            <li>Under Sign-in and security, choose Delete my account.</li>
            <li>Type DELETE and confirm. It happens straight away.</li>
          </ol>
          <Link to="/student/account" className={mbtn({ kind: "learn", className: "mt-4 no-underline" })}>
            Go to my account
          </Link>
        </section>

        <section>
          <h2 className={heading}>In the app</h2>
          <p className={text}>Open Me, then Sign-in and security, then Delete my account.</p>
        </section>

        <section>
          <h2 className={heading}>Can't log in?</h2>
          <p className={text}>
            Email{" "}
            <a href={mail} className="break-all font-bold text-teal-700 dark:text-teal-300">
              {config.contactEmail}
            </a>{" "}
            from the address you signed up with, and we'll delete it for you.
          </p>
        </section>

        <section>
          <h2 className={heading}>What is deleted, and what we keep</h2>
          <ul className={`list-disc pl-5 space-y-2 ${text}`}>
            <li>Deleted: your profile, watch progress, chat, screenshots and sign-in. Any weeks you've paid for go with them.</li>
            <li>Kept: payment records (email, amount, date and reference), for accounting and refunds.</li>
          </ul>
        </section>
      </div>
    </div>
  );
};

export default DeleteAccount;
