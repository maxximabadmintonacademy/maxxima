# Parent Portal schedule QA (staging only)

Run from the repository root: `node tests/parent_schedule_vm.mjs`.
The test runs the real Parent Portal render functions against synthetic data.
It does not connect to Supabase, write bookings or send notifications.

Before release, use a test parent account on isolated staging:
1. Create a recurring group at Venue A, 11:00–13:00. Create one dated session at Venue B, 09:00–11:00, while leaving the recurring class unchanged.
2. Assign synthetic children from two different test families to different courts through the dated session's groups. Check both accounts on Home, Upcoming Sessions and Change / Cancel. Each must show the dated time and venue and only the child's assigned court. No other student's name or court should appear.
3. Leave a child unassigned on a split session. Its court should be omitted. Also verify a normal one-court dated session, and a projected recurring session without any dated record (weekly time and venue, no court).
4. Cancel the dated session. Home skips it, Upcoming lists it as cancelled without a court, and Change / Cancel is unavailable. Verify the app still follows the dated time for the cancellation notice calculation.
5. Test BM, English and Chinese. Reopen the app after changing a group assignment on staging and check the updated court. Test live refresh separately if required; it depends on the staging realtime configuration.
6. Verify the staging parent role can read the correct dated group rows, cannot read another family's attendance, and never needs new or broadened production access for this UI change.

Do not merge or publish until staging QA and owner approval are complete. A court shown here is the assigned court, not independent confirmation from the venue.
