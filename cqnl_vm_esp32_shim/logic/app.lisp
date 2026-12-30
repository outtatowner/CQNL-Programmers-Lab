; (. asm (. Qt<T> (. lisp ()))) on ESP32* VM shim
; No masters. No slaves. peer mesh<T> only.
(define self student)
(define turn 0)
(define cell 4)
(emit-int turn)
(emit-int cell)
(emit-ratio cell)
; peer emit is PEER_EMIT in native ASM — same T=ratio
