from operator import ge, lt
from types import SimpleNamespace

from sqlalchemy import BigInteger, DateTime, String, cast, column, select, table
from sqlalchemy.dialects.postgresql import JSONB

from app.common.catalogue import CatalogueRepository

AUDIT = table(
    "audit_log",
    column("id", BigInteger),
    column("actorId", BigInteger),
    *(
        column(name, String)
        for name in ("actorType", "functionCode", "action", "entityName", "entityKey", "requestId")
    ),
    column("oldData", JSONB),
    column("newData", JSONB),
    column("createdAt", DateTime(timezone=True)),
    column("updatedAt", DateTime(timezone=True)),
    schema="dms",
)
# Read-only display name of the acting account; SYSTEM rows have no actor.
ACTOR = table("app_user", column("id", BigInteger), column("fullName", String), schema="dms").alias(
    "actor"
)


class AuditRepository(CatalogueRepository):
    model = SimpleNamespace(id=AUDIT.c.id)
    columns = {**dict(AUDIT.c.items()), "actorName": ACTOR.c.fullName}
    ranges = {"createdFrom": (AUDIT.c.createdAt, ge), "createdTo": (AUDIT.c.createdAt, lt)}

    def query(self):
        return select(
            *(
                cast(col, String).label(name)
                if name in {"id", "actorId", "oldData", "newData"}
                else col.label(name)
                for name, col in self.columns.items()
            )
        ).select_from(AUDIT.outerjoin(ACTOR, ACTOR.c.id == AUDIT.c.actorId))
