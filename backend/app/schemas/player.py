import datetime
from typing import Any, Dict, Optional
from pydantic import BaseModel, ConfigDict


class PlayerVehicleUpdate(BaseModel):
    vehicle_config: Dict[str, Any]


class PlayerOut(BaseModel):
    id: str
    created_at: datetime.datetime
    runs_played: int = 0
    best_score: int = 0
    last_run_at: Optional[datetime.datetime] = None
    vehicle_config: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(from_attributes=True)
