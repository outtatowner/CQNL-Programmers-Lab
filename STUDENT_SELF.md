# Whole app: * → self → * · self := student

## Axiom (everywhere)

```
*->self->*
emit *
* := self
self := (. self (. * ()))
self := student
```

| Layer | self | * (carrier) |
|-------|------|-------------|
| Studio shell | student | App UI |
| 5D Flow Board | student | voxels / holons |
| Idea / brainstorm | student | templates + Ollama |
| Co-author | student | si proposals |
| Firmware export | student | generated package |

## Files

| Path | Role |
|------|------|
| `src/engine/student_self.ts` | State, fold, seal, storage |
| `src/engine/student_self_app.ts` | Session singleton + subscribe |
| `src/components/StudentSelfBadge.tsx` | HUD witness + Seal/Reject |
| `src/components/Mc5dFlowStudio.tsx` | Badge + subscribe |
| `server.ts` | Ollama told it is * not self |

## Lifecycle

1. App load → `initStudentSelfFromStorage()`
2. Ollama / blueprint starts → `onCarrierProposal('ollama'|'blueprint')`
3. Student accepts Idea → `onStudentAcceptStar(summary, carrier)`
4. Student rejects → `onStudentRejectStar()`
5. Badge always shows `self:=student · sealed N · open M`

## Law

- No carrier may set `self` to anything but student.
- Publish / flash / seal holes only after student action.
- Congruence scores student seals, not model tokens.
