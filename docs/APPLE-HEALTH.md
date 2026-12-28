# Workouts from Apple Health

A website cannot read Apple Health. A shortcut on the iPhone can send Apple Watch workouts to ZWEI instead. It needs iOS 26 and two free apps:

- [Shortcuts](https://support.apple.com/guide/shortcuts/welcome/ios), installed on every iPhone.
- [Actions](https://sindresorhus.com/actions). Shortcuts itself has no action that reads workouts. Actions adds **Find Workout**.

These steps follow the published descriptions of both apps and have not been tried on a physical iPhone yet. Names of single fields can differ slightly.

## Create the key

Open ZWEI, then **Profile > App > Workouts from Apple Health > Create import key** and copy the key. It is shown once. It can only add workouts to your account and cannot read anything.

## Build the shortcut

1. In Shortcuts, tap **+** and name the shortcut "Send workouts to ZWEI".
2. Add **Find Workout** from Actions. Add the filter **Start Date is in the last 2 days**. Allow access to workouts when asked.
3. Add **Repeat with Each** for the workouts found. The next two actions go inside.
4. Add **Format Date** for the **Start Date** of the repeat item, with the format **ISO 8601** and **Include ISO 8601 Time** turned on.
5. Add **Get Contents of URL** with `https://zwei-app.de/api/import/workouts`. Tap **Show More** and set:
   - **Method**: POST
   - **Headers**: `Authorization` with the value `Bearer YOUR_KEY`, using your own key
   - **Request Body**: JSON with these text fields:

| Key        | Value                                         |
| ---------- | --------------------------------------------- |
| `type`     | Workout type of the repeat item               |
| `start`    | Formatted date from step 4                    |
| `duration` | Duration of the repeat item                   |
| `calories` | Active calories of the repeat item (optional) |
| `distance` | Distance of the repeat item (optional)        |

Run it once by hand. Each workout answers with `"added": true` and the kind and minutes ZWEI understood. Compare the minutes with your watch. A plain number is read as seconds, so if Actions gives you minutes, write `min` after the value. The distance needs its unit, such as `5.2 km`. If only a number arrives, write the unit after the value, otherwise the distance is left out.

## Run it automatically

In Shortcuts, open **Automation**, add **Apple Watch Workout** with **Ends**, choose **Run Immediately** and select the shortcut. The watch needs a moment to pass on a workout, so add **Wait** for 60 seconds at the start. Health data is locked while the iPhone is locked. A run that finds nothing is not lost, because the next one sends the last two days again.

## What ZWEI does

- Imported workouts are private until you share them. They count towards your own weekly goal.
- A workout is added once, also when it is sent again or was deleted in ZWEI. An activity of the same kind and day with nearly the same minutes that you recorded in ZWEI is kept instead.
- Up to 20 workouts per minute are accepted.
- Routes and heart rate are not transferred.
- **Turn off** in Profile, a new password and deleting your account make the key invalid.
