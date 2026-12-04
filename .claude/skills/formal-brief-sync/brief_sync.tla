------------------------ MODULE brief_sync ------------------------
VARIABLES mark, command, reported, inflight, present

vars == <<mark, command, reported, inflight, present>>

Items == {"mail:a", "mail:b", "web:c"}

IsMail(i) == i # "web:c"

IsArchive(m) == m \in {"queued", "synced", "failed"}

Clearable(i) == mark[i] # "none" /\ ~(IsMail(i) /\ mark[i] = "synced")

QueuedMailArchive(i) == mark[i] = "queued" /\ IsMail(i)

Init ==
  /\ mark = [i \in Items |-> "none"]
  /\ command = [i \in Items |-> "none"]
  /\ reported = {}
  /\ inflight = {}
  /\ present = Items

UserArchive(i) ==
  /\ i \in present
  /\ mark[i] \in {"none", "synced", "failed"}
  /\ mark' = [mark EXCEPT ![i] = IF IsMail(i) THEN "queued" ELSE "synced"]
  /\ command' = [command EXCEPT ![i] = "archive"]
  /\ reported' = {}
  /\ UNCHANGED <<inflight, present>>

UserUndo(i) ==
  /\ i \in present
  /\ Clearable(i)
  /\ mark' = [mark EXCEPT ![i] = "none"]
  /\ command' = [command EXCEPT ![i] = "none"]
  /\ reported' = {}
  /\ UNCHANGED <<inflight, present>>

UserUndoRefused(i) ==
  /\ i \in present
  /\ mark[i] # "none"
  /\ ~Clearable(i)
  /\ UNCHANGED vars

WorkerReadQueued ==
  /\ reported' = {i \in Items : QueuedMailArchive(i)}
  /\ inflight' = {i \in Items : QueuedMailArchive(i)}
  /\ UNCHANGED <<mark, command, present>>

WorkerSync(i) ==
  /\ i \in inflight
  /\ mark' = IF IsArchive(mark[i]) THEN [mark EXCEPT ![i] = "synced"] ELSE mark
  /\ inflight' = inflight \ {i}
  /\ reported' = {}
  /\ UNCHANGED <<command, present>>

WorkerFail(i) ==
  /\ i \in inflight
  /\ mark' = IF IsArchive(mark[i]) THEN [mark EXCEPT ![i] = "failed"] ELSE mark
  /\ inflight' = inflight \ {i}
  /\ reported' = {}
  /\ UNCHANGED <<command, present>>

Ingest ==
  /\ present' \in SUBSET Items
  /\ UNCHANGED <<mark, command, reported, inflight>>

NoResurrectedArchiveAfterUndo ==
  \A i \in Items : command[i] = "none" => mark[i] = "none"

QueuedImpliesArchivedMail ==
  \A i \in reported : mark[i] = "queued" /\ IsMail(i)

IngestPreservesActiveMark ==
  \A i \in Items : (command[i] = "archive" /\ i \in present) => IsArchive(mark[i])

TypeOK ==
  /\ mark \in [Items -> {"none", "queued", "synced", "failed"}]
  /\ command \in [Items -> {"none", "archive"}]
  /\ reported \subseteq Items
  /\ inflight \subseteq Items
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
