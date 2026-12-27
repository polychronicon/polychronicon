# Decisions that Claude made, 26 December 2026

The author allowed Claude to decide and to merge without asking, as long as each decision is logged. Each decision can be undone;
how is said where it is not plain. New ones are added at the end.

## The rename: Chronicle becomes Polychronicon

Asked: that everything called Chronicle gets the name Polychronicon.

1.  **Everything that a user sees** has the new name: windows, messages, the start screen, the program, the README.
2.  **Project files** get the new name in their `format` line when they are saved (`polychronicon-project`,
    `polychronicon-novel`). Files with the old name are read for good, also a folder that has both. Opening a project
    changes nothing. After the first save with a change, a version under the old name can't open the project any more.
    The author has said before that v0.7 doesn't need to.
3.  **Settings** (`settings.json`, `recent.json`, `window.json`, the words added to the dictionary) are copied from the old
    settings folder at the first start. The old folder is not changed or removed.
4.  **The id of the program** changes too (`appId` in `package.json`). No version was installed under the old one, so nothing stands
    beside it.
5.  **Names inside the code** and the variables for tests change as well. A test script that still uses an old variable is
    stopped with a message. Without that, the app would start in sight, with the real settings of the computer.
6.  **Finished documents keep the old name.** The rule in the index says that they are not changed. Documents that are kept
    up to date get the new name, and the index says what the old one was.
7.  **The project folder keeps its name**, and so do old branches, because work in progress depends on that path.
8.  **The start screen gets the full logo**, with the name in its own lettering. At first only the symbol was used, because
    the app still had the old name. The toolbar has the name as text, as before.
9.  **The version becomes 0.9.0**, because 0.8.0 can't open what it saves.

## The order of the work

10. First the rename, then the connections of an entry whose file is missing, then the user guide. One at a time, because
    the first two change the same file, and the guide needs new pictures with the new name.

## After the rename

The rename was checked and merged at `2bfd24e`. Its own small choices are in `2026-12-26-rename.md`.

11. **An older project is not written before its first real change.** The rename chat chose this, and it stays. Open tabs and the
    place in a novel are therefore not kept in such a project until something is changed.
12. **Also checked with copies of real projects and settings.** Looking around changes no file. After the first
    save, entries, connections and places are the same, but for the name and for "Bible", which becomes "Lore" as was decided.
13. **An older fault is repaired as well, in its own commit:** for a moment after going to another entry, the date fields hold the
    date of the entry before. `e2e-links` fails because of it in 1 of 9 runs, and a date could end up in the wrong entry. Without this
    repair no test run can be trusted.

## Connections of an entry whose file is missing

14. **They stay in `timeline.json`, out of sight,** with the places by hand, and are back when the file is back. No new field in the
    project files, and no message: the novel has its grey row already, and a file that the writer removes needs no reminder.
15. **What the writer deletes in the app stays deleted,** with its connections, as now.
16. **If the connections that come back would make a loop** with what was changed in the meantime, the ones made in the meantime
    win. The others are not shown, and are not thrown away.

## After the two repairs

Both were checked and merged at `191635e`. The small choices are in `2026-12-26-missing-file.md`.

17. **The rename chat did both repairs,** not a new chat: a new chat can only be started in answer to a message that the author typed.
18. **The date fault was real, and is repaired** (`c3a8c38`): a key pressed in the first milliseconds after going to another entry
    saved the date of the entry before in the new one.
19. **Two differences from number 16, both accepted:** a second connection between the same two entries, and one backwards in time,
    are shown. The app shows both today, and hiding them would take away something that can be seen now.
20. **A missing `timeline.json` is not replaced by an empty one at opening.** Not asked for, accepted: it is the same loss, for all
    connections at once.
21. **Also checked with copies of real projects:** 641 times with one or more files missing, nothing was lost. The
    version before lost connections, places or both in 556 of those.
22. **Left as it is, for the author to decide:** an entry file that is there but empty; a connection made while `timeline.json` is missing;
    a changed main calendar while an entry is missing; which novel was open when the file of a novel is missing.

## The end of the work

23. **The user guide is updated and merged too.** It belongs to the app, and showed the old name.
24. **`master` is moved up to the finished version.** It was still at v0.7. New chats can start from it, and in old code test windows
    take the focus.
25. **The guide is merged at `b1efe56`,** after a check of its 299 steps, its links and all 18 pictures. The guide chat left a few things
    out that a new user doesn't need: the message about an unfinished paste, "0 min read", Ctrl+Shift+click, the menu highlight.
26. **Words that break in a menu are repaired before the end:** the new wrapping broke "Yellow" and other short words in the
    menu on selected text. No check visited that menu. It is a fault in work that was asked for, so it is not left for later.
27. **Not repaired, because it is older and only a matter of looks:** the orange "i" on a connection turns grey under the mouse.
28. **The menu repair is merged at `cc26f5d`.** The chat chose one general rule: a word breaks only when it is longer than its line. Its
    six small choices are in `2026-12-26-menu-words.md`. Its tour now visits 153 places, and found a few more broken words.
29. **Left as they are, small and older:** after OK is refused in a window that asks for a name, Esc works only after a click in the
    field; the badge "Months · compact" can lie over the note of a connection.

## Before the rename

Left to Claude, and written down afterwards.

30. **Menus:** Enter on a greyed-out row does nothing; the list for a link scrolls along with the arrow keys; the up arrow starts at the
    last row.
31. **The scroll bars, the wrapping and the logo were done in one chat,** on a branch of their own, for the reason in number 17.
32. **The logo:** version B of the design, "The drawn line", with the simpler drawing for icons up to 24 pixels. Only the symbol at first.
33. **Three repairs were added after the checks:** tick boxes that shrank to a dot, all ticks amber where some were blue, and an error
    box of a test that could come up on the main screen (it did once, for about 90 seconds).
