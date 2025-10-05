Project Relay: Frontend Theme & UI Guide
1. Core Philosophy
This document outlines the visual identity and theme for the Relay dashboard. The aesthetic is modern, dark-mode-native, clean, and spacious with subtle glowing accents. Inspired by the provided images, the theme prioritizes clarity, focus, and a professional, tech-forward feel. The UI should feel calm and intuitive, using color and light intentionally to draw attention to interactive elements and important information.

2. Tailwind Theme Configuration (tailwind.config.js)
This is the foundation of our theme. All developers should work within these defined tokens.

JavaScript

// tailwind.config.js
const colors = require('tailwindcss/colors');

module.exports = {
  theme: {
    extend: {
      colors: {
        // Core Palette
        'background': '#0f172a', // A very dark, deep slate blue. The absolute base. (slate-950)
        'surface': '#1e293b',    // The background for cards, modals, and panels. (slate-800)
        'primary': '#f8fafc',    // The primary, brightest text color. (slate-50)
        'secondary': '#94a3b8',  // Secondary text for labels, subtitles, and icons. (slate-400)
        'subtle': '#475569',     // For borders, dividers, and disabled elements. (slate-600)

        // Accent Palette (Inspired by the magenta highlight)
        'accent': '#d946ef',     // A vibrant fuchsia for active states and primary actions. (fuchsia-500)
        'accent-hover': '#c026d3', // A slightly darker fuchsia for hover states. (fuchsia-600)
        'accent-glow': '#d946ef',

        // Status Palette (Inspired by the glowing tags)
        'status-blue': colors.blue[500],
        'status-green': colors.emerald[500],
        'status-yellow': colors.amber[400],
        'status-purple': colors.violet[500],
        'status-red': colors.red[500],
      },
      fontFamily: {
        'sans': ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', '"Noto Sans"', 'sans-serif'],
      },
      boxShadow: {
        // Custom glow effect for tags and active elements
        'glow-accent': '0 0 12px 1px rgba(217, 70, 239, 0.4)',
        'glow-blue': `0 0 12px 1px ${colors.blue[500]}40`, // Adding 40 for 25% opacity
        'glow-green': `0 0 12px 1px ${colors.emerald[500]}40`,
        'glow-yellow': `0 0 12px 1px ${colors.amber[400]}40`,
        'glow-purple': `0 0 12px 1px ${colors.violet[500]}40`,
        'glow-red': `0 0 12px 1px ${colors.red[500]}40`,
      }
    },
  },
  plugins: [],
};
3. Component Styling Guide
Layout
Main Background: The entire app window. Should use the darkest color to create depth.

Classes: bg-background text-primary

Sidebar: The primary navigation area. It should sit on the main background.

Classes: bg-background or a slightly lighter bg-slate-900 to differentiate. It should have generous padding. p-6

Content Area: The main workspace where content and cards reside.

Classes: Should use the main bg-background. Padding should be generous to avoid feeling cramped. p-8 or p-12

Typography
Page Headings (e.g., "Finance Dashboard"): Large, bold, and with slightly increased letter spacing for a refined look.

Classes: text-2xl font-bold tracking-wide text-primary

Card/Section Titles: Smaller than page headings, semi-bold.

Classes: text-lg font-semibold text-primary

Body/Paragraph Text: Standard size and weight, using the secondary text color for a softer feel than pure white.

Classes: text-base font-normal text-secondary

Labels & Metadata (e.g., "PROJECTS", dates): Small, uppercase, with wide letter spacing.

Classes: text-xs font-medium uppercase tracking-wider text-secondary

Cards & Panels
Appearance: Cards are the primary content containers. They should "float" on the background. They have soft, rounded corners and a very subtle border to lift them off the background.

Classes: bg-surface border border-subtle rounded-xl p-6

Navigation & Interactive Elements
Sidebar Links: Menu items should be clean, with an icon and text. They should have a subtle hover effect and a very prominent active state, as seen in the inspiration.

Default State: flex items-center gap-x-3 text-secondary rounded-lg p-2

Hover State: hover:bg-surface hover:text-primary

Active State (Crucial): The active link should have a solid background of our accent color and a subtle glow to draw the eye.

Classes: bg-accent text-primary shadow-glow-accent

Buttons
Primary Button (e.g., "Quick Start"): A solid, high-contrast button for primary actions.

Classes: bg-accent hover:bg-accent-hover text-primary font-semibold rounded-lg px-5 py-2.5 transition-colors

Secondary/Subtle Button: For less important actions, uses a subtle border instead of a solid background.

Classes: bg-surface text-secondary font-medium rounded-lg px-5 py-2.5 ring-1 ring-inset ring-subtle hover:ring-secondary

Badges & Status Tags
Appearance: As seen in the inspiration, these should be pill-shaped, colorful, and have a distinct glow to make them stand out.

Base Classes: inline-flex items-center gap-x-1.5 rounded-full px-3 py-1 text-sm font-medium

Example (Blue Status): bg-status-blue/20 text-status-blue shadow-glow-blue (Using the color with 20% opacity for the background creates the desired effect).

Example (Green Status): bg-status-green/20 text-status-green shadow-glow-green

Icons
Style: Use a consistent, modern outline icon set like Heroicons.

Styling: Icons should typically match the color of the text they accompany.

Default: w-5 h-5 text-secondary

In an active link: w-5 h-5 text-primary