---- MODULE Lifecycle ----
EXTENDS Naturals
CONSTANTS Fence, Pin, Defer, Exclusive
VARIABLES ready, stopped, running, saved, target, active, phase, bytes, held, dest
v == <<ready,stopped,running,saved,target,active,phase,bytes,held,dest>>
Init == /\ ready=FALSE /\ stopped=FALSE /\ running=FALSE /\ saved=2
        /\ active=1 /\ target=0 /\ phase=0 /\ bytes=FALSE /\ held=FALSE /\ dest=0
Restore == /\ ~ready /\ (~stopped \/ ~Fence) /\ ready'=TRUE /\ running'=TRUE
           /\ UNCHANGED <<stopped,saved,target,active,phase,bytes,held,dest>>
Stop == stopped'=TRUE /\ running'=FALSE /\ UNCHANGED <<ready,saved,target,active,phase,bytes,held,dest>>
Command == /\ ~stopped /\ (ready \/ ~Defer) /\ saved<3
           /\ saved'=(IF ready THEN saved+1 ELSE 1)
           /\ UNCHANGED <<ready,stopped,running,target,active,phase,bytes,held,dest>>
Start == running /\ phase=0 /\ target'=active /\ phase'=1
         /\ UNCHANGED <<ready,stopped,running,saved,active,bytes,held,dest>>
Switch == running /\ active'=3-active /\ UNCHANGED <<ready,stopped,running,saved,target,phase,bytes,held,dest>>
Put == running /\ phase=1 /\ phase'=2 /\ bytes'=TRUE /\ held'=TRUE
      /\ UNCHANGED <<ready,stopped,running,saved,target,active,dest>>
Commit == running /\ phase=2 /\ phase'=3 /\ dest'=(IF Pin THEN target ELSE active)
          /\ UNCHANGED <<ready,stopped,running,saved,target,active,bytes,held>>
OtherGC == ~Exclusive /\ bytes'=FALSE /\ UNCHANGED <<ready,stopped,running,saved,target,active,phase,held,dest>>
Crash == /\ ready'=FALSE /\ stopped'=FALSE /\ running'=FALSE /\ UNCHANGED <<saved,active,bytes>>
         /\ held'=bytes /\ phase'=(IF phase=3 THEN 3 ELSE 0)
         /\ UNCHANGED <<dest,target>>
Next == Restore \/ Stop \/ Command \/ Start \/ Switch \/ Put \/ Commit \/ OtherGC \/ Crash
Safe == ~(stopped /\ running) /\ saved>=2 /\ (held => bytes) /\ (phase=3 => (bytes /\ dest=target))
Witness == ~(phase=3 /\ active#target /\ stopped)
====
