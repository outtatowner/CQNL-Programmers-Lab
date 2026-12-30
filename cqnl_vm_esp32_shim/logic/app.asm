; typed PRINT + PEER_EMIT — T tags shared with Studio typemap
LOADI R0, 0
STOREG R0, 0
LOADI R0, 4
STOREG R0, 1
LOADG R0, 0
PRINT R0 ; T=int
LOADG R0, 1
PRINT R0 ; T=int
LOADG R0, 1
PRINT R0 ; T=ratio
LOADG R0, 1
PEER_EMIT R0 ; T=ratio
HALT
