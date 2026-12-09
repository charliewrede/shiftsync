# ShiftSync User Guide

Everything you need to use ShiftSync day to day. If you just want to try it, open the [live app](https://charliewrede.github.io/shiftsync/) and click **Explore with sample data**.

- [1. Install it on your iPhone](#1-install-it-on-your-iphone)
- [2. First-time setup](#2-first-time-setup)
- [3. Adding shifts and events](#3-adding-shifts-and-events)
- [4. Repeating shifts](#4-repeating-shifts)
- [5. Editing, moving and deleting](#5-editing-moving-and-deleting)
- [6. The Sunday planner](#6-the-sunday-planner)
- [7. Getting reminders on your iPhone](#7-getting-reminders-on-your-iphone)
- [8. Hours, pay and overlaps](#8-hours-pay-and-overlaps)
- [9. Jobs, calendars and settings](#9-jobs-calendars-and-settings)
- [10. Sync between your iPhone and computer](#10-sync-between-your-iphone-and-computer)
- [11. Keyboard shortcuts](#11-keyboard-shortcuts)
- [12. Troubleshooting & FAQ](#12-troubleshooting--faq)

---

## 1. Install it on your iPhone

1. Open **<https://charliewrede.github.io/shiftsync/>** in **Safari**.
2. Tap the **Share** button (square with an arrow), then **Add to Home Screen** → **Add**.
3. Open ShiftSync from your Home Screen. It runs full-screen like an app and works offline.

**On a Mac:** open the link in Safari and choose **File → Add to Dock** (macOS Sonoma or later). ShiftSync then opens as its own app from the Dock or Launchpad. In Chrome or Edge, click the install icon in the address bar.

To use the same schedule on both, turn on [sync](#10-sync-between-your-iphone-and-computer).

**Updates install themselves.** Whenever you switch back to ShiftSync it checks for a new version, downloads it in the background, and switches over right away, or, if you're in the middle of editing something, as soon as you leave the app. To check by hand, or to see which version you have, go to **Settings → Data → App version**. Your events are never touched by an update.

## 2. First-time setup

The welcome screen asks for:

- **Your three job names**, e.g. “Coffee Shop”, “Warehouse”, “Dog Walking”. Each gets its own color.
- **Hourly rates** (optional), only used to estimate weekly pay. If a job pays different rates for different shifts, or pays a stipend, set that up afterwards in **Settings → Calendars** (see [Hours, pay and overlaps](#8-hours-pay-and-overlaps)).
- **When to remind you to plan your week** (Sundays at 6:00 PM by default). You can change this, or add more check-ins, later in **Settings → Reminders**.

Already use ShiftSync on another device? Tap **Link it with a sync code** at the bottom instead, and type the code from that device's **Settings → Sync**. Your schedule loads and the two stay in sync.

You also get two personal calendars: **Personal** and **Errands & chores**. You can rename, recolor, add or remove calendars anytime in **Settings → Calendars**.

## 3. Adding shifts and events

Any of these opens the event editor:

- Click **Create** (or the **+** button on iPhone), or press <kbd>c</kbd>.
- **Click or drag** across empty time on the calendar. Dragging sets the start and end.
- In month view, click a day.

In the editor:

| Field | Tips |
|---|---|
| **Title** | e.g. “Opening shift”. |
| **Calendar** | Pick which job (or Personal/Errands). ShiftSync remembers the last one you used. |
| **Starts / Ends** | Changing the start keeps the same length. For an **overnight shift** (10 PM–6 AM), set the end date to the next day. |
| **Recent times** | One-tap chips with this job's most common shift times. Most shifts take two taps. |
| **Repeat** | See [Repeating shifts](#4-repeating-shifts). |
| **Pay rate** | Shown when the job has more than one rate. Pick which one this shift is paid at; the estimate next to it updates as you change times. |
| **Reminder** | From “at start time” up to 1 week before. Set the default in **Settings → Reminders**. |
| **Location / Notes** | Location becomes a tappable Apple Maps link. |

## 4. Repeating shifts

Choose **Repeat** in the editor:

- **Daily**, **Weekly on (day)**, **Every weekday**, **Monthly on day N**, **Annually**
- **Custom…** for anything else:
  - Repeat every **N** days / weeks / months / years (e.g. *every 2 weeks*)
  - For weekly: pick any combination of days (e.g. **M W F**)
  - Ends **never**, **on a date**, or **after N occurrences**

The summary under the custom options (e.g. *“Every 2 weeks on Mon, Wed · 10 times”*) shows exactly what you'll get.

> Monthly events on the 29th–31st skip months that don't have that day, and yearly events on Feb 29 only happen in leap years. This is the same behavior as Apple and Google Calendar.

## 5. Editing, moving and deleting

- **Click an event** to see its details. From there you can **Edit** (<kbd>e</kbd>), **Duplicate**, or **Delete** (<kbd>Delete</kbd>).
- **Drag** an event to move it. **Drag its bottom edge** to change the end time.
- For a **repeating** event, ShiftSync asks what to change:
  - **This event**: only this occurrence (e.g. you swapped one shift).
  - **This and following events**: from here on (e.g. your hours change starting next week).
  - **All events**: the whole series.
- Made a mistake? Click **Undo** in the message at the bottom, or press <kbd>⌘Z</kbd> / <kbd>Ctrl+Z</kbd>.

## 6. The Sunday planner

On the days you have a **Plan my week** check-in (Sundays by default; see [check-ins](#check-ins)), a banner appears: **“Planning time. Plan the week of …”**. Click **Plan now** (or **Plan week** in the toolbar, or press <kbd>p</kbd>) anytime.

**Step 1: Shifts.** Each job gets a card with its shifts for the week and total hours.
- **Add shift** opens the editor already set to that job and your usual times.
- **Copy last week** copies last week's one-off shifts into this week, skipping duplicates. Repeating shifts already appear automatically.
- Overlaps are listed so you can sort them out.

**Step 2: Errands.** Check what you need to get done this week (Laundry, Groceries, Meal prep, Clean room) or add your own. Click **Find times**, and ShiftSync places each one in free time:
- only between your errand hours (default 8 AM–9 PM),
- with a buffer around shifts (default 30 min),
- never in the past, and spread across different days.

Adjust any day/time, uncheck anything you want to skip, then **Add to calendar**.

**Step 3: Review.** See hours and estimated pay per job, total work hours, and any remaining overlaps. Click **Send to iPhone Calendar** to get reminders on your phone, then **Finish**.

You can change errand hours, the buffer, and your errand list in **Settings → Errands**.

## 7. Getting reminders on your iPhone

ShiftSync can notify you while it's open. For reminders when it's closed, it hands your schedule to Apple Calendar, which then alerts you like any other calendar event.

**First time:**
1. *(Recommended)* In the iPhone **Calendar** app, tap **Calendars → Add Calendar** and create one called **ShiftSync**. This keeps ShiftSync events separate and easy to refresh.
2. In ShiftSync, open **Send to iPhone Calendar** (sidebar, or the last planner step).
3. Leave **Everything** selected and **Include your check-ins** checked.
4. Tap **Download .ics** (or **Share… → Calendar**). iOS shows the events. Tap **Add All** and choose the **ShiftSync** calendar.
5. Make sure **Settings → Notifications → Calendar** is allowed on your iPhone.

**After you make changes:**
- Export again with **Only new and changed events**. Only events you added or edited since your last export are included.
- A calendar file can *add* events to your phone but can't *remove* them. If you **edited or deleted** something, delete the old copy in Apple Calendar.
- **Clean refresh** (simplest after big changes): delete the **ShiftSync** calendar on your phone, create it again, and import **Everything**.

> **If nothing happens when you tap Download** in the Home Screen app, open the same address in regular Safari and export from there. iOS sometimes handles downloads differently in installed web apps.

**Notifications while ShiftSync is open:** turn them on in **Settings → Reminders**. On iPhone this only works from the Home Screen app (iOS 16.4+).

### Check-ins

Check-ins are reminders *you* schedule, as often or as rarely as you like. Set them up in **Settings → Reminders → Check-ins**. Each one has:

- **What:** *Plan my week* (opens the planning banner until that week is planned), *Today’s schedule*, or *Tomorrow’s schedule* (a summary like “6h of work · 9:00 AM Tutoring, 3:00 PM Cafe”).
- **Days:** tap the day circles, or use **Every day**, **Weekdays** or **Weekends**.
- **Time.**
- **Repeat:** every week, or every 2, 3 or 4 weeks. For every few weeks, **Starting** picks which week counts first.

Examples: *Today’s schedule* on weekdays at 7:30 AM, *Tomorrow’s schedule* every evening at 9 PM, *Plan my week* every other Sunday. Add as many as you want, switch any off with its checkbox, or delete them all for no check-ins.

While ShiftSync is open, a check-in shows a message (and a notification, if turned on). For alerts when it's closed, **Send to iPhone Calendar** with **Include your check-ins** checked. Calendar alarms can't include your live schedule, so they just say “Check today's schedule in ShiftSync”. If you change or remove a check-in after exporting, delete the old one in Apple Calendar and export again.

## 8. Hours, pay and overlaps

- The sidebar shows the **current week's hours per job**, estimated **pay**, and the **total**.
- Overlapping events are **outlined in red** on the calendar and listed in the sidebar. Click an item to jump to it.
- **Remote vs in person:** every calendar has a default, **In person** or **Remote**, in **Settings → Calendars** (*Work location* for jobs, *Usually* for personal calendars). Each event can override it with **Where** in the event editor, e.g. a Zoom call on your Personal calendar, or one in-person session of a remote job. The overlap rules:
  - **Two jobs** overlapping are always flagged, remote or not.
  - **Anything involving a personal event** is flagged only if **both are in person**. An online class during an in-person shift, or the dentist during a remote shift, is fine.

  Remote calendars show a **REMOTE** tag in the sidebar.

**Setting up pay.** In **Settings → Calendars**, each job has a **Pay** option:

| Option | Use it when | Example |
|---|---|---|
| **By the hour / shift** | You're paid per hour, per shift, or different rates for different kinds of shifts. Add one line per rate, with a name, an amount, and **per hour** or **per shift**. | Untapped Learning: “Tutoring” $21 per hour, “Lead” $31 per hour |
| **Fixed stipend** | You get the same amount no matter how many hours you work. | AmeriCorps: $1,450 per month |
| **Not tracked** | You don't want pay estimates for this job. | |

- When a job has more than one rate, the event editor shows a **Pay rate** picker. Shifts you don't set use the **first** rate (marked *default*), so put your most common rate first.
- A repeating shift uses the same rate for every occurrence. To pay one occurrence differently, edit it with **This event**.
- A **stipend** is counted as its weekly share (monthly × 12 ÷ 52) and shown with a **~** in the sidebar. The weekly review also shows what it works out to per hour you actually worked.
- The weekly review breaks a job's pay down by rate, e.g. *2h Tutoring · $42, 3h Lead · $93*.
- Estimates are before taxes and don't include tips.

## 9. Jobs, calendars and settings

### Adding a job or personal calendar

You can have as many jobs and personal calendars (classes, gym, family, appointments…) as you like. To add one, use any of these:

- **+ Add a job or calendar** under *My calendars* in the sidebar,
- **Add job** or **Add personal calendar** in **Settings → Calendars**,
- **+ New calendar…** at the bottom of the *Calendar* list while creating an event. The new calendar is picked for that event right away.

Choose **Job** (its shifts count toward weekly hours and pay) or **Personal**, give it a name, and pick a color: one of the swatches or **+** for any color. Set whether its events are usually **in person or remote** (this decides [which overlaps are flagged](#8-hours-pay-and-overlaps)), and for a job, its **pay**: hourly or per-shift rates (several if pay depends on the shift) or a fixed stipend.

### Changing them later

Open **Settings** (gear icon; on iPhone it's at the bottom of the ☰ menu):

- **Calendars**: rename, recolor (any color), switch between Job and Personal, set work location and pay, **reorder** with the ▲▼ arrows, add or delete calendars. Deleting a calendar deletes its events (you can undo). With sync on, all of this syncs to your other devices, including the order.
- **Reminders**: notifications while open, default reminder, [check-ins](#check-ins), whether weeks start on Sunday or Monday.
- **Errands**: hours errands can be scheduled, buffer around shifts, your errand list and durations.
- **Data**: backups, sample data, erase everything.

Click a calendar's checkbox in the sidebar to show/hide it. **Double-click** a calendar name to show only that one.

## 10. Sync between your iPhone and computer

Sync keeps one schedule on all your devices. There's no account: devices are linked with a private **sync code**.

1. On the device that has your schedule (say your Mac): **Settings → Sync → Turn on sync**. You'll see a code like `7KQM-2XPA-9DFE-HT4W-R3NB`.
2. On the other device (your iPhone, from the Home Screen app): **Settings → Sync → I have a sync code**, type the code, and tap **Link this device**. On a brand-new install you can do this from the welcome screen instead.

That's it. Changes appear on the other device within a few seconds while it's open, and right away when you switch back to it. Offline? Keep using ShiftSync; changes sync when you're back online. If you edit different shifts on two devices while offline, both edits are kept. If you edit the *same* shift on both, the later edit wins.

The sidebar shows the sync status (“Synced just now”, “Offline · will sync later”). Tap it to open sync settings.

**Privacy.** Your schedule is encrypted on your device with the sync code before it's uploaded, so the sync server stores only scrambled data it can't read. The code itself never leaves your devices. Anyone who has the code can see and change your schedule, so share it only with your own devices.

**Turning it off.** *Turn off on this device* stops syncing here and leaves everything else alone. *Turn off everywhere* deletes the server copy and unlinks every device. Each device keeps its own copy of your schedule either way. A synced schedule that nobody opens for a year is deleted from the server automatically.

> Safari and the Home Screen app keep separate data. Link the copy you actually use, which is usually the Home Screen app.

### Backups

**Settings → Data → Download backup** saves everything as a `.json` file, and **Restore from backup…** loads one. It's worth keeping one before big changes. Backups also work as a manual way to move data without sync.

> Clearing Safari's website data, or not opening a Home Screen web app for a long time, can remove its stored data. With sync on, your other devices and the server still have a copy.

## 11. Keyboard shortcuts

Press <kbd>?</kbd> in the app to see these.

| Key | Action |
|---|---|
| <kbd>c</kbd> | Create event |
| <kbd>t</kbd> | Today |
| <kbd>j</kbd> / <kbd>→</kbd> · <kbd>k</kbd> / <kbd>←</kbd> | Next / previous |
| <kbd>d</kbd> <kbd>x</kbd> <kbd>w</kbd> <kbd>m</kbd> <kbd>a</kbd> | Day · 3 days · Week · Month · Schedule view |
| <kbd>p</kbd> | Plan my week |
| <kbd>/</kbd> | Search |
| <kbd>e</kbd> · <kbd>Delete</kbd> | Edit · delete the open event |
| <kbd>⌘Z</kbd> / <kbd>Ctrl+Z</kbd> | Undo |
| <kbd>Esc</kbd> | Close dialog |

## 12. Troubleshooting & FAQ

**I don't get notifications.**
Notifications from ShiftSync itself only work while it's open. For reliable reminders, use [Send to iPhone Calendar](#7-getting-reminders-on-your-iphone) and check that Calendar notifications are allowed in iPhone Settings.

**I see duplicate events in Apple Calendar.**
You imported **Everything** more than once. Delete the ShiftSync calendar on your phone, create it again, and import once. After that, use **Only new and changed events**.

**Will updating the app delete my events?**
No. Updates replace only the app's code, not your data, which stays in your browser on your device. The next time you open or reload ShiftSync you get the new version with all your events. When an update changes how data is stored, ShiftSync converts your existing data automatically.

**My data disappeared.**
Data is per browser and per device. Safari in a tab and the Home Screen app don't share storage, and clearing website data erases it. If sync was on, link the device again with your sync code; otherwise restore from a backup.

**Sync says “Sync problem”.**
Tap **Sync now** in **Settings → Sync**. If it keeps failing, the message underneath says why. ShiftSync keeps working and saves everything on the device in the meantime.

**I lost my sync code.**
Open **Settings → Sync** on any device that's still linked; the code is shown there.

**Can other people see my schedule?**
No. Without sync, nothing is uploaded anywhere. With sync, the server stores only encrypted data that can't be read without your sync code. The public GitHub repository contains only the app's code.

**Does it handle daylight saving time?**
Yes. Times are stored as local wall-clock times, so a 9:00 AM shift stays at 9:00 AM all year.
