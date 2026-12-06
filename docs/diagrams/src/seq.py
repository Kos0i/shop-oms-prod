import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle
plt.rcParams['font.family']='DejaVu Sans'
actors=['Клиент\n(UI / витрина)','API\nGateway','Order\nService','Inventory\nService','MongoDB']
xs=[0.9,3.1,5.4,7.7,10.2]
steps=[ # (from,to,text,style,color)
 (0,1,'mutation createOrder(customer, items)','solid'),
 (1,2,'POST /orders','solid'),
 (2,3,'GET /products/{id}  (для каждой позиции)','solid'),
 (3,2,'200 {sku, name, price}','dashed'),
 (2,4,'insert order (status = PENDING)','solid'),
 (2,3,'POST /stock/reserve {orderId, items}','solid'),
 (3,4,'findOneAndUpdate({stock ≥ n}, {$inc: −n})','solid'),
 (3,2,'201 резерв  |  409 INSUFFICIENT_STOCK','dashed'),
 (2,4,'update order → CONFIRMED | REJECTED','solid'),
 (2,1,'201 Order {status, total, items}','dashed'),
 (1,0,'data.createOrder {…}','dashed'),
]
top=0; dy=0.62; n=len(steps)
fig,ax=plt.subplots(figsize=(7.0,0.52*n+1.7))
H=dy*n+1.6
ax.set_xlim(-0.6,11.4); ax.set_ylim(-H,1.2); ax.axis('off')
for x,a in zip(xs,actors):
    ax.add_patch(FancyBboxPatch((x-0.9,0.0),1.8,0.9,boxstyle='round,pad=0.02',fc='#eef3ff',ec='#2557d6',lw=1.2))
    ax.text(x,0.45,a,ha='center',va='center',fontsize=8.5)
    ax.plot([x,x],[0,-H+0.2],ls=(0,(4,3)),color='#888888',lw=0.9,zorder=0)
y=-0.65
for i,(a,b,t,st) in enumerate(steps):
    x0,x1=xs[a],xs[b]
    col='#c0392b' if 'INSUFFICIENT' in t else '#222222'
    ax.annotate('',xy=(x1,y),xytext=(x0,y),arrowprops=dict(arrowstyle='-|>' if st=='solid' else '->',ls='-' if st=='solid' else (0,(4,2)),color=col,lw=1.2))
    mx=(x0+x1)/2
    ax.text(mx,y+0.1,f'{i+1}. {t}',ha='center',va='bottom',fontsize=7.6,color=col,
            bbox=dict(fc='white',ec='none',pad=0.8,alpha=0.9))
    y-=dy
# activation note
ax.text(11.35,-H+0.55,'сплошная стрелка — вызов,\nпунктир — ответ',ha='right',va='bottom',fontsize=7,color='#555555')
plt.savefig('../seq_create_order.png',dpi=200,bbox_inches='tight',facecolor='white')
plt.savefig('../seq_create_order.svg',bbox_inches='tight',facecolor='white')
