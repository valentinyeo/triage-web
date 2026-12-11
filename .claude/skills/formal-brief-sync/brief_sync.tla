------------------------ MODULE brief_sync ------------------------
EXTENDS Naturals
VARIABLES mark, command, reported, inflight, attempt, resultAttempt, present

vars == <<mark, command, reported, inflight, attempt, resultAttempt, present>>

Items == {"mail:a", "mail:b", "web:c"}

NoAttempt == 0

Attempts == {0, 1, 2}

MaxAttempt(i) == IF i = "mail:a" THEN 2 ELSE 1

IsMail(i) == i # "web:c"

IsArchive(m) == m \in {"queued", "synced", "failed"}

Clearable(i) == mark[i] # "none" /\ ~(IsMail(i) /\ mark[i] = "synced")

QueuedMailArchive(i) == mark[i] = "queued" /\ IsMail(i)

CanApply(i) == mark[i] = "queued" /\ inflight[i] = attempt[i]

Init ==
  /\ mark = [i \in Items |-> "none"]
  /\ command = [i \in Items |-> "none"]
  /\ reported = {}
  /\ inflight = [i \in Items |-> NoAttempt]
  /\ attempt = [i \in Items |-> 0]
  /\ resultAttempt = [i \in Items |-> 0]
  /\ present = Items

UserArchive(i) ==
  /\ i \in present
  /\ attempt[i] < MaxAttempt(i)
  /\ mark[i] \in {"none", "synced", "failed"}
  /\ mark' = [mark EXCEPT ![i] = IF IsMail(i) THEN "queued" ELSE "synced"]
  /\ command' = [command EXCEPT ![i] = "archive"]
  /\ attempt' = [attempt EXCEPT ![i] = attempt[i] + 1]
  /\ reported' = {}
  /\ UNCHANGED <<inflight, resultAttempt, present>>

UserUndo(i) ==
  /\ i \in present
  /\ Clearable(i)
  /\ mark' = [mark EXCEPT ![i] = "none"]
  /\ command' = [command EXCEPT ![i] = "none"]
  /\ reported' = {}
  /\ UNCHANGED <<inflight, attempt, resultAttempt, present>>

UserUndoRefused(i) ==
  /\ i \in present
  /\ mark[i] # "none"
  /\ ~Clearable(i)
  /\ UNCHANGED vars

WorkerReadQueued ==
  /\ reported' = {i \in Items : QueuedMailArchive(i)}
  /\ inflight' = [i \in Items |->
       IF QueuedMailArchive(i) THEN attempt[i] ELSE NoAttempt]
  /\ UNCHANGED <<mark, command, attempt, resultAttempt, present>>

WorkerSync(i) ==
  /\ inflight[i] # NoAttempt
  /\ mark' = IF CanApply(i) THEN [mark EXCEPT ![i] = "synced"] ELSE mark
  /\ resultAttempt' = IF CanApply(i)
                        THEN [resultAttempt EXCEPT ![i] = inflight[i]]
                        ELSE resultAttempt
  /\ inflight' = [inflight EXCEPT ![i] = NoAttempt]
  /\ reported' = {}
  /\ UNCHANGED <<command, attempt, present>>

WorkerFail(i) ==
  /\ inflight[i] # NoAttempt
  /\ mark' = IF CanApply(i) THEN [mark EXCEPT ![i] = "failed"] ELSE mark
  /\ resultAttempt' = IF CanApply(i)
                        THEN [resultAttempt EXCEPT ![i] = inflight[i]]
                        ELSE resultAttempt
  /\ inflight' = [inflight EXCEPT ![i] = NoAttempt]
  /\ reported' = {}
  /\ UNCHANGED <<command, attempt, present>>

Ingest ==
  /\ present' \in SUBSET Items
  /\ UNCHANGED <<mark, command, reported, inflight, attempt, resultAttempt>>

NoResurrectedArchiveAfterUndo ==
  \A i \in Items : command[i] = "none" => mark[i] = "none"

QueuedImpliesArchivedMail ==
  \A i \in reported : mark[i] = "queued" /\ IsMail(i)

IngestPreservesActiveMark ==
  \A i \in Items : (command[i] = "archive" /\ i \in present) => IsArchive(mark[i])

SyncAppliesOnlyToMatchingAttempt ==
  \A i \in Items :
    IsMail(i) /\ mark[i] \in {"synced", "failed"}
      => resultAttempt[i] = attempt[i]

TypeOK ==
  /\ mark \in [Items -> {"none", "queued", "synced", "failed"}]
  /\ command \in [Items -> {"none", "archive"}]
  /\ reported \subseteq Items
  /\ inflight \in [Items -> Attempts]
  /\ attempt \in [Items -> Attempts]
  /\ resultAttempt \in [Items -> Attempts]
  /\ present \subseteq Items

Next ==
  \/ WorkerReadQueued
  \/ Ingest
  \/ \E i \in Items : UserArchive(i)
  \/ \E i \in Items : UserUndo(i)
  \/ \E i \in Items : UserUndoRefused(i)
  \/ \E i \in Items : WorkerSync(i)
  \/ \E i \in Items : WorkerFail(i)

Spec == Init /\ [][Next]_vars
=========================================================================
