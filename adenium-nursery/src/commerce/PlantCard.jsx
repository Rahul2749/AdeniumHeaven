import { Check, MessageCircle, Plus } from "lucide-react";
import NurseryPhoto from "../components/NurseryPhoto";
import { photoEnquiryUrl } from "../data/nurseryPhotos";
import { money, price, useCommerce } from "./CommerceContext";
import "./PlantCard.css";

const compactMoney = (value) => money(value).replace(/\.00$/, "");

export default function PlantCard({ photo, product }) {
  const { add, bag } = useCommerce();
  const name = product?.name || photo.name;
  const reference = product?.reference || photo.reference;
  const enquiryPhoto = { ...photo, name, reference };
  const purchasable = product && product.type !== "enquiry";
  const wholePlant = photo.wholePlant || product?.type === "exact";
  const quantity = bag.find((item) => item.id === product?.id)?.quantity || 0;
  const atLimit = purchasable && quantity >= Math.min(product.stock, 100);
  const href = product ? `#/plant/${product.id}` : photoEnquiryUrl(photo);
  const external = product
    ? {}
    : { target: "_blank", rel: "noopener noreferrer" };

  return (
    <article className="nursery-product-card">
      <a
        className={`nursery-product-photo${wholePlant ? " nursery-product-photo--whole" : ""}`}
        href={href}
        {...external}
        aria-label={`View ${name}`}
      >
        <NurseryPhoto
          photo={photo}
          fit={wholePlant ? "contain" : "cover"}
          sizes="(max-width: 700px) 50vw, (max-width: 1100px) 33vw, 25vw"
        />
        {purchasable && !product.stock && (
          <span className="nursery-unavailable">Out of stock</span>
        )}
        <span className="nursery-product-badge">
          {product?.type === "exact" ? "Exact plant" : reference}
        </span>
      </a>
      <div className="nursery-product-info">
        <p className="nursery-product-type">
          {product?.type === "exact" ? reference : photo.group}
        </p>
        <h3>
          <a href={href} {...external}>
            {name}
          </a>
        </h3>
        <div className="nursery-product-buy">
          <div className="nursery-product-price">
            {purchasable ? (
              <>
                <span>{compactMoney(price(product))}</span>
                {product.discount > 0 && (
                  <del>{compactMoney(product.price)}</del>
                )}

              </>
            ) : (
              <span className="nursery-product-enquiry">Ask for price</span>
            )}
          </div>
          {purchasable ? (
            <button
              type="button"
              className="nursery-product-add"
              disabled={!product.stock || atLimit}
              aria-label={
                !product.stock
                  ? `${name} is sold out`
                  : atLimit
                    ? `${name} is already in your bag`
                    : `Add ${name} to bag`
              }
              onClick={() => {
                add(product);
              }}
            >
              {atLimit && product.stock > 0 ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Plus size={18} aria-hidden="true" />
              )}
            </button>
          ) : (
            <a
              className="nursery-product-add"
              href={photoEnquiryUrl(enquiryPhoto)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enquire on WhatsApp about ${name}, reference ${reference}`}
            >
              <MessageCircle size={18} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
