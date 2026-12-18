"use strict";

const HI_MAP = {
  "Home": "होम",
  "Courses": "कोर्स",
  "Classes": "कक्षाएं",
  "Current Affairs": "करेंट अफेयर्स",
  "Prelims Practice": "प्रीलिम्स अभ्यास",
  "Mains & Mentors": "मेन्स और मेंटर्स",
  "Counselling": "काउंसलिंग",
  "More": "अधिक",
  "Study Resources": "अध्ययन सामग्री",
  "About Us": "हमारे बारे में",
  "Login": "लॉगिन",
  "Logout": "लॉगआउट",
  "Explore Courses": "कोर्स देखें",
  "Explore": "देखें",
  "Join": "शामिल हों",
  "Book Demo": "डेमो बुक करें",
  "Enroll Now": "अभी नामांकन करें",
  "Learn • Lead • Serve": "सीखें • नेतृत्व करें • सेवा करें",
};

function makeTranslator(lang = "en") {
  return (key) => (lang === "hi" && HI_MAP[key] ? HI_MAP[key] : key);
}

module.exports = { makeTranslator };
