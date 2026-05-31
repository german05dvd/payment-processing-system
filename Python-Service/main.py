# Here we process the payments

from fastapi import FastAPI
from pydantic import BaseModel, Field        
from datetime import datetime, timezone  
import random           
import string           

application = FastAPI(
    title="Payment Processing Service",
    description="Simulate a payment gateway with 80% of approval and 20% of rejection",
    version="1.0.0")

class PayRequest(BaseModel):
    amount: float = Field(..., gt=0, description="Payment amount must be greater than zero")
    currency: str = Field(default="USD", pattern="^(USD|EUR|MLC|CUP)$", description="Allowed currency")

class PayResponse(BaseModel):
    pay_status: str
    authorization_code: str | None = None
    reason: str | None = None
    timestamp: str

def gen_authcode() -> str:
    # 6 random characters (uppercase letters/numbers), e.g., 'AUTH-7F3A9B'
    code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
    return f"AUTH-{code}"

def rejected_reasons() -> str:
    reasons = [
        "Insufficient funds",
        "Card blocked by issuer",
        "Suspicious transaction",
        "Credit limit exceeded",
        "Bank gateway error"]
    return random.choice(reasons)


@application.post("/process",
    response_model=PayResponse,           
    status_code=200,
    summary="Process a payment",
    description="Receive an amount and simulate a bank's response (80% approved, 20% rejected).")

async def process_payment(request: PayRequest):
    """ Steps:
    1) FastAPI has already validated that the amount is > 0 and the currency is one of USD|EUR|MLC|CUP.
    2) Generate a random number between 0 and 1.
    3) If it is <= 0.8 (80%), approve.
    4) If it is > 0.8 (20%), rejected.
    5) Return an ISO 8601 timestamp for traceability. """
    
    probability = random.random()
    rightnow = datetime.now(timezone.utc).isoformat()
    
    if probability <= 0.8:
        return PayResponse(
            pay_status="approved",
            authorization_code=gen_authcode(),
            timestamp=rightnow)
    else:
        return PayResponse(
            pay_status="rejected",
            reason=rejected_reasons(),
            timestamp=rightnow)

@application.get("/health", summary="Verify the service's pay_status.")
async def health_check():
    return {"status": "ok", "service": "payment-processor"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:application", host="0.0.0.0", port=5000, reload=True)