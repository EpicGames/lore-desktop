# Diagnostics data

Lore Desktop can measure how long Lore commands take, so slow operations can be found and fixed. This page lists exactly what that measurement holds, and what it never holds.

## Who sends it

The open-source build of Lore Desktop sends nothing.

Some builds can report diagnostics to Epic. Those builds ask you first, and send nothing unless you choose **Share diagnostics**. You can change your choice at any time in **Settings → Privacy**.

## What every record carries

- Build details sent with every record: the app's version, the kind of build (for example a development, nightly or release build), the operating system and processor type, and, in builds that report to a shared collector, a fixed name for that collector. None of this is about you or your repository.

## What one command record holds

Each Lore command the app runs produces one record. A record holds:

- The command name, such as `branchList`, and the lane it ran on, which says whether it ran inside the app or in a background worker.
- Timings: when the command was queued, sent, started, finished, and handled, and how long each phase between those took.
- Whether the command waited for a lock, and the kind of lock: repository, shared store, or unknown.
- Which other commands might have been holding that lock: their command names and how long they had been running. Nothing else about them.
- How many events the command produced, and how many commands were already running when it started.
- Rough size buckets for the repository: the number of files, revisions, and branches, each as a range such as "1k-10k", never an exact count.
- Whether the repository view is full or partial, whether the repository uses a shared store, and whether the command ran cold or warm.
- The outcome: the status code, the Lore error code if there was one, and whether the command was cancelled.
- A random correlation id and a random command id, so related records can be grouped. The command id is created by the app's main process for each command, so neither carries anything about you or your repository.

## What is never sent

- File paths or file names
- Repository names or branch names
- The text of view rules
- Commit messages
- User names or email addresses
- The text of error messages

## The local copy

The app also writes these records to a file in the app's logs folder. Each running instance of the app writes its own file, named `diagnostics-<process id>.jsonl`, and files left by older instances are pruned. These files stay on your computer. You can open one to see exactly what a record looks like.
