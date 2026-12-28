# Activities from Strava

A web app cannot record GPS while the phone is locked. Strava can, so ZWEI can take over what Strava recorded. Imported activities are ordinary ZWEI activities: they count towards your weekly goal and can be shared with your partner.

## One activity from a file

This works on any device and brings distance, time and the route.

1. Open the activity on [strava.com](https://www.strava.com) in the browser and sign in. Strava offers [exports](https://support.strava.com/en-us/articles/15401919-exporting-your-data-and-bulk-export) on its website only, not in its app. If the phone opens the app instead, use a computer or request the desktop website.
2. Open the menu with the three dots and choose **Export GPX**.
3. In ZWEI, open **Activity > Import from Strava** and choose the file. Check the details, decide whether to share, and save.

The file is read on your device. ZWEI calculates the distance from the positions and leaves out longer stops, so the values can differ slightly from Strava. The map is visible only to you, as with activities recorded in ZWEI. The same activity is not added twice. An activity without GPS, such as a treadmill run, has to be entered by hand.

## Automatically through Apple Health

This needs an iPhone and brings type, time, distance and calories, but no route. It has not been tried on a physical iPhone yet.

1. In the Strava app, open **Settings > Manage Apps and Devices > Health** and turn on **Send to Health** ([Strava's instructions](https://support.strava.com/en-us/articles/15402024-apple-health-and-strava)).
2. Set up the shortcut from [Workouts from Apple Health](APPLE-HEALTH.md), including `distance`.
3. In Shortcuts, open **Automation**, add **App**, select Strava and **Is Closed**, choose **Run Immediately** and select the shortcut.

Activities arrive privately. Share them from **Profile > Your activities**.

## Why there is no direct link to Strava

Checked on 28 December 2026. The [Strava API Policy](https://www.strava.com/legal/api_policy) of 1 June 2026 allows an app to show data from the API only to the person it belongs to (sections 2.3 and 6.1), so a partner could not see a run. It also limits storage to seven days (6.2) and [requires a paid subscription](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428) from the developer. ZWEI therefore does not use the Strava API. Both ways above use data that you export yourself.
